/** subscribers.js — list, search, import, export, unsubscribe, delete. */
import { h, toast, dialog, csvCell, download, fmtDate, parseList } from './dom.js';

import { askConfirm } from './dialog.js';
const FILTERS = [['confirmed', 'Confirmed'], ['pending', 'Pending'], ['unsubscribed', 'Unsubscribed'], ['bounced', 'Bounced'], ['all', 'All']];
const BADGE = { confirmed: 'success', pending: 'warning', unsubscribed: 'secondary', bounced: 'danger' };

export async function subscribersView(root, ctx) {
    const { api, info } = ctx;
    const st = { filter: 'confirmed', q: '', rows: [], total: 0 };
    let counts = info.counts || {};

    const countsBar = h('div', { class: 'd-flex flex-wrap gap-1' });
    const note = h('div', { class: 'small text-muted my-2' });
    const body = h('div');
    const search = h('input', { class: 'form-control form-control-sm', type: 'search', placeholder: 'Search email or name…', style: { maxWidth: '240px' },
        onkeydown: (e) => { if (e.key === 'Enter') { st.q = e.target.value.trim(); load(); } } });

    root.replaceChildren(
        h('div', { class: 'd-flex flex-wrap gap-2 align-items-center mb-2' }, countsBar,
            h('div', { class: 'ms-auto d-flex gap-2 flex-wrap' }, search,
                h('button', { class: 'btn btn-sm btn-primary', text: '+ Add contact', onclick: openAdd }),
                h('button', { class: 'btn btn-sm btn-outline-secondary', text: 'Import', onclick: openImport }),
                h('button', { class: 'btn btn-sm btn-outline-secondary', text: 'Export CSV', onclick: exportCsv }),
                info.sheetUrl ? h('a', { class: 'btn btn-sm btn-outline-secondary', href: info.sheetUrl, target: '_blank', rel: 'noopener', text: 'Open the Sheet' }) : null)),
        h('details', { class: 'small text-muted mb-2' },
            h('summary', { text: 'Where is the signup form?' }),
            h('div', { class: 'mt-1' },
                h('p', { class: 'mb-1', text: 'Visitors subscribe through a form you place on your own site:' }),
                h('ol', { class: 'mb-1 ps-3' },
                    h('li', { text: 'Open the page where it should appear (for example your home page or footer) in the editor.' }),
                    h('li', { text: 'Add a block: Forms → Newsletter Signup. Or insert a ready-made section from Templates → Newsletter.' }),
                    h('li', { text: 'Publish the site. The form is already connected to this newsletter.' })),
                h('p', { class: 'mb-0', text: 'Everyone who signs up gets a confirmation email first, and appears here as Pending until they click it.' }))),
        note, body);

    function paintCounts() {
        countsBar.replaceChildren(...FILTERS.map(([key, label]) => {
            const n = key === 'all' ? counts.total || 0 : counts[key] || 0;
            return h('button', { class: 'btn btn-sm ' + (st.filter === key ? 'btn-primary' : 'btn-outline-secondary'), onclick: () => { st.filter = key; load(); } },
                label, h('span', { class: 'badge text-bg-light ms-1', text: String(n) }));
        }));
    }

    async function refreshCounts() { try { counts = (await api({ action: 'info' })).counts; } catch (e) { if (e.name === 'AuthError') throw e; } paintCounts(); }

    async function load() {
        paintCounts();
        body.replaceChildren(h('div', { class: 'p-3 text-muted', text: 'Loading…' }));
        const r = await api({ action: 'subscribers', status: st.filter, q: st.q, limit: 200 });
        st.rows = r.subscribers; st.total = r.total;
        note.textContent = st.total > st.rows.length ? `Showing the latest ${st.rows.length} of ${st.total}. Export the CSV for everyone.` : '';
        paint();
    }

    async function act(fn, msg) { try { await fn(); toast(msg, 'success'); await refreshCounts(); await load(); } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); } }

    function paint() {
        if (!st.rows.length) { body.replaceChildren(h('div', { class: 'card card-body text-center text-muted', text: st.q ? 'No subscribers match your search.' : 'No subscribers here yet.' })); return; }
        body.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'table-responsive' }, h('table', { class: 'table align-middle mb-0' },
            h('thead', null, h('tr', null, ['Email', 'Name', 'Status', 'Lang', 'Signed up', ''].map((x) => h('th', { text: x })))),
            h('tbody', null, st.rows.map((s) => h('tr', null,
                h('td', { dir: 'ltr', text: s.email }), h('td', { dir: 'auto', text: s.name }),
                h('td', null, h('span', { class: 'badge text-bg-' + (BADGE[s.status] || 'light'), text: s.status })),
                h('td', { text: s.lang }),
                h('td', { class: 'small text-nowrap', title: s.consentText || '', text: fmtDate(s.createdAt) + (s.source === 'import' ? ' · imported' : s.source === 'manual' ? ' · added by you' : '') }),
                h('td', { class: 'text-end text-nowrap' },
                    s.status === 'confirmed' ? h('button', { class: 'btn btn-sm btn-outline-secondary me-1', text: 'Unsubscribe', onclick: () => act(() => api({ action: 'subStatus', ids: [s.id], status: 'unsubscribed' }), 'Unsubscribed') }) : null,
                    h('button', { class: 'btn btn-sm btn-outline-danger', text: 'Delete', onclick: async () => {
                        if (await askConfirm(`Delete ${s.email} permanently? (Their consent record is deleted too.)`, { confirmText: 'Delete' })) act(() => api({ action: 'subDelete', ids: [s.id] }), 'Deleted');
                    } })))))))));
    }

    const ADD_ERRORS = { 'bad-email': 'That email address does not look right.', exists: 'This person is already subscribed.', unsubscribed: 'This person unsubscribed. They have to sign up again themselves.', assure: 'Please confirm that this person agreed to receive your emails.', mail: 'The confirmation email could not be sent. Check the sender in Settings.' };

    function openAdd() {
        const f = { email: '', name: '', lang: 'en', mode: 'confirmed', assure: false };
        const input = (label, key, attrs = {}) => h('div', { class: 'mb-2' }, h('label', { class: 'form-label small mb-1', text: label }),
            h('input', { class: 'form-control', ...attrs, oninput: (e) => { f[key] = e.target.value; } }));
        const note = h('div', { class: 'form-check mt-2' }, h('input', { class: 'form-check-input', type: 'checkbox', id: 'sjn-add-assure', onchange: (e) => { f.assure = e.target.checked; } }),
            h('label', { class: 'form-check-label small', for: 'sjn-add-assure', text: 'This person has agreed to receive emails from me, and I can show when and how they agreed.' }));
        const consent = h('div', null, note);
        const mode = (value, title, hint) => h('label', { class: 'd-block border rounded p-2 mb-2' },
            h('input', { class: 'form-check-input me-2', type: 'radio', name: 'sjn-add-mode', checked: f.mode === value, onchange: () => { f.mode = value; consent.hidden = value !== 'confirmed'; } }),
            h('strong', { text: title }), h('div', { class: 'small text-muted ms-4', text: hint }));
        const body2 = h('div', null,
            input('Email address', 'email', { type: 'email', dir: 'ltr', placeholder: 'sara@example.com', autocomplete: 'off' }),
            input('Name (optional)', 'name', { type: 'text', dir: 'auto', maxlength: 100 }),
            h('div', { class: 'mb-3' }, h('label', { class: 'form-label small mb-1', text: 'Language of their emails' }),
                h('select', { class: 'form-select form-select-sm', style: { maxWidth: '200px' }, onchange: (e) => { f.lang = e.target.value; } }, h('option', { value: 'en', text: 'English' }), h('option', { value: 'ar', text: 'العربية' }))),
            mode('confirmed', 'Add them as subscribed', 'They already agreed (in person, by phone, on paper…). They start receiving your newsletters right away.'),
            mode('invite', 'Send them a confirmation email', 'They are added as pending and only become subscribers when they click the link in the email.'),
            consent);
        dialog('Add a contact', body2, [{ label: 'Cancel', kind: 'light' }, { label: 'Add', kind: 'primary', onClick: async () => {
            if (!f.email.trim()) { toast('Enter an email address', 'warning'); return false; }
            if (f.mode === 'confirmed' && !f.assure) { toast(ADD_ERRORS.assure, 'warning'); return false; }
            try {
                const r = await api({ action: 'subAdd', email: f.email, name: f.name, lang: f.lang, mode: f.mode, assure: f.assure });
                toast(r.status === 'pending' ? `Confirmation email sent to ${f.email.trim()}` : `${f.email.trim()} added`, 'success');
                st.filter = r.status === 'pending' ? 'pending' : 'confirmed';
                await refreshCounts(); await load();
            } catch (e) { if (e.name === 'AuthError') throw e; toast(ADD_ERRORS[e.code] || e.message, 'danger'); return false; }
        } }]);
    }

    function openImport() {
        const f = { text: '', lang: 'en', assure: false };
        const area = h('textarea', { class: 'form-control', rows: 8, placeholder: 'sara@example.com, Sara, en\nomar@example.com, Omar', oninput: (e) => { f.text = e.target.value; } });
        const file = h('input', { class: 'form-control form-control-sm mb-2', type: 'file', accept: '.csv,.txt', onchange: async (e) => { const t = await e.target.files[0]?.text(); if (t != null) { area.value = t; f.text = t; } } });
        const body2 = h('div', null,
            h('p', { class: 'small text-muted', text: 'One person per line: email, name (optional), language code (optional). Paste or choose a CSV file.' }),
            file, area,
            h('div', { class: 'mt-2' }, h('label', { class: 'form-label small', text: 'Default language' }),
                h('select', { class: 'form-select form-select-sm', style: { maxWidth: '200px' }, onchange: (e) => { f.lang = e.target.value; } }, h('option', { value: 'en', text: 'English' }), h('option', { value: 'ar', text: 'العربية' }))),
            h('div', { class: 'form-check mt-3' }, h('input', { class: 'form-check-input', type: 'checkbox', id: 'sjn-assure', onchange: (e) => { f.assure = e.target.checked; } }),
                h('label', { class: 'form-check-label small', for: 'sjn-assure', text: 'I confirm that these people have agreed to receive emails from me, and I can show when and how they agreed.' })));
        dialog('Import subscribers', body2, [{ label: 'Cancel', kind: 'light' }, { label: 'Import', kind: 'primary', onClick: async () => {
            const list = parseList(f.text);
            if (!list.length) { toast('Nothing to import', 'warning'); return false; }
            if (!f.assure) { toast('Please confirm that these people agreed to receive your emails', 'warning'); return false; }
            try {
                const r = (await api({ action: 'import', list, lang: f.lang, assure: true })).result;
                toast(`${r.added} added · ${r.skipped} already on the list · ${r.invalid} invalid`, 'success');
                await refreshCounts(); await load();
            } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); return false; }
        } }]);
    }

    async function exportCsv() {
        try {
            const rows = [];
            for (let offset = 0; offset < 5000; offset += 500) {
                const r = await api({ action: 'subscribers', status: st.filter, q: st.q, limit: 500, offset });
                rows.push(...r.subscribers);
                if (offset + 500 >= r.total) break;
            }
            const head = ['email', 'name', 'status', 'language', 'signed_up', 'confirmed_at', 'unsubscribed_at', 'consent_at', 'consent_text', 'source'];
            const lines = [head.join(',')].concat(rows.map((s) => [s.email, s.name, s.status, s.lang, s.createdAt, s.confirmedAt, s.unsubscribedAt, s.consentAt, s.consentText, s.source].map(csvCell).join(',')));
            download(`subscribers_${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');   // BOM: Arabic names open correctly in Excel
            toast(`${rows.length} subscribers exported`, 'success');
        } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); }
    }

    paintCounts();
    await load();
}
