/** customers.js — the people behind the tickets: list, search, a page per customer (details, tickets across channels, notes), edit, delete everywhere. */
import { h, toast, dialog, csvCell, download } from './dom.js';
import { askConfirm } from './dialog.js';
import { CHANNELS } from './channels.js';
import { when, statusWord } from './tickets.js';

export async function customersView(root, ctx) {
    const { api } = ctx;
    const st = { q: '', rows: [], total: 0 };
    const body = h('div');
    const note = h('div', { class: 'small text-muted my-2' });
    const search = h('input', { class: 'form-control form-control-sm', type: 'search', placeholder: 'Search name, e-mail, company, tag…', style: { maxWidth: '280px' }, 'aria-label': 'Search customers',
        onkeydown: (e) => { if (e.key === 'Enter') { st.q = e.target.value.trim(); load(); } } });
    root.replaceChildren(h('div', { class: 'd-flex flex-wrap gap-2 align-items-center mb-2' }, h('strong', { text: 'Customers' }),
        h('div', { class: 'ms-auto d-flex gap-2 flex-wrap' }, search,
            h('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: () => edit(null) }, h('i', { class: 'bi bi-plus-lg me-1' }), 'Add customer'),
            h('button', { class: 'btn btn-sm btn-outline-secondary', type: 'button', onclick: exportCsv }, h('i', { class: 'bi bi-download me-1' }), 'CSV'))), note, body);

    async function load() {
        const r = await api({ action: 'listCustomers', q: st.q, limit: 200 });
        st.rows = r.customers; st.total = r.total;
        note.textContent = st.total > st.rows.length ? `Showing ${st.rows.length} of ${st.total}. Narrow the search or export the CSV.` : '';
        paint();
    }
    const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); } };

    function paint() {
        if (!st.rows.length) { body.replaceChildren(h('div', { class: 'card card-body text-center text-muted', text: st.q ? 'No customers match your search.' : 'Customers appear here as people write to you through your channels.' })); return; }
        body.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'table-responsive' }, h('table', { class: 'table table-hover align-middle mb-0' },
            h('thead', null, h('tr', null, ['Name', 'E-mail', 'Tickets', 'Via', 'Last seen', 'Tags'].map((x) => h('th', { text: x })))),
            h('tbody', null, st.rows.map((c) => h('tr', { class: 'sjh-crow', tabindex: '0', onclick: () => open(c.id), onkeydown: (e) => { if (e.key === 'Enter') open(c.id); } },
                h('td', { dir: 'auto', text: c.name || '—' }), h('td', { dir: 'ltr', text: c.email }), h('td', { text: String(c.tickets) }), h('td', { class: 'small', text: c.sources }),
                h('td', { class: 'small text-nowrap', text: when(c.lastSeen) }), h('td', { class: 'small', text: c.tags }))))))));
    }

    const open = guard(async (id) => {
        const r = await api({ action: 'getCustomer', id });
        const c = r.customer;
        const noteBox = h('textarea', { class: 'form-control form-control-sm', rows: 2, maxlength: 2000, placeholder: 'A private note about this customer', 'aria-label': 'Note' });
        const notes = h('div', null, r.notes.map((n) => noteLine(n)));
        const view = h('div', null,
            h('div', { class: 'mb-2' }, h('div', { dir: 'auto', class: 'fw-semibold', text: c.name || '—' }), h('div', { class: 'small', dir: 'ltr', text: c.email }), c.phone ? h('div', { class: 'small', text: c.phone }) : null,
                c.company ? h('div', { class: 'small', dir: 'auto', text: c.company }) : null, c.tags ? h('div', { class: 'small text-muted', text: 'Tags: ' + c.tags }) : null,
                c.notes ? h('div', { class: 'small mt-1', dir: 'auto', style: { whiteSpace: 'pre-wrap' }, text: c.notes }) : null,
                h('div', { class: 'small text-muted', text: `First seen ${when(c.firstSeen)} · via ${c.sources || '—'}` })),
            h('h6', { class: 'mt-3', text: `Timeline (${r.tickets.length})` }),
            r.tickets.length ? h('ul', { class: 'list-unstyled sjh-timeline' }, r.tickets.map((t) => h('li', null,
                h('span', { class: 'small text-muted me-2', text: when(t.updated) }), h('span', { class: 'badge text-bg-light me-1', text: CHANNELS[t.channel] || t.channel }), h('span', { dir: 'auto', text: t.subject || t.ref }),
                h('span', { class: 'small text-muted ms-2', text: statusWord(ctx, t.status) })))) : h('p', { class: 'small text-muted', text: 'No tickets yet.' }),
            h('h6', { class: 'mt-3', text: 'Notes' }), notes, noteBox,
            h('button', { class: 'btn btn-sm btn-outline-secondary mt-1', type: 'button', text: 'Add note', onclick: guard(async () => { const text = noteBox.value.trim(); if (!text) return; const n = await api({ action: 'addNote', target: 'customer:' + c.id, text }); notes.append(noteLine(n.note)); noteBox.value = ''; }) }));
        dialog(c.name || c.email || 'Customer', view, [
            { label: 'Delete everywhere', kind: 'outline-danger', onClick: async (close) => { if (await removeEverywhere(c, r.tickets.length)) close(); return false; } },
            { label: 'Edit', kind: 'outline-secondary', onClick: (close) => { close(); edit(c); return false; } },
            { label: 'Close', kind: 'primary' },
        ], { wide: true });
    });
    const noteLine = (n) => h('div', { class: 'sjh-note' }, h('div', { dir: 'auto', style: { whiteSpace: 'pre-wrap' }, text: n.text }), h('div', { class: 'small text-muted', text: `${(ctx.info.names || {})[String(n.by || '').toLowerCase()] || n.by} · ${when(n.ts)}` }));

    /** Hub rows first (it says which conversations were theirs), then each channel is asked to erase them too: a privacy request must reach everywhere. */
    async function removeEverywhere(c, n) {
        if (!(await askConfirm(`Delete ${c.name || c.email} and their ${n} ticket${n === 1 ? '' : 's'} from the helpdesk and from the channels they came through? This cannot be undone.`, { confirmText: 'Delete' }))) return false;
        try {
            const r = await api({ action: 'deleteCustomer', id: c.id });
            const failed = [];
            for (const ch of ctx.channels) {
                const refs = r.refs.filter((x) => x.channel === ch.id).map((x) => x.ref);
                if (!refs.length) continue;
                try { await ch.call({ action: 'channelDelete', refs }); } catch (e) { if (e.name === 'AuthError') throw e; failed.push(ch.name); }
            }
            const gone = [...new Set(r.refs.map((x) => x.channel))].filter((id) => !ctx.channels.some((ch) => ch.id === id));
            toast(failed.length || gone.length ? `Deleted here. Also delete their conversations in ${[...failed, ...gone.map((g) => CHANNELS[g] || g)].join(', ')} by hand.` : 'Deleted everywhere', failed.length || gone.length ? 'warning' : 'success');
            await load(); return true;
        } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); return false; }
    }

    function edit(c) {
        const f = { name: c ? c.name : '', email: c ? c.email : '', phone: c ? c.phone : '', company: c ? c.company : '', tags: c ? c.tags : '', notes: c ? c.notes : '' };
        const field = (key, label, extra = {}) => h('div', { class: 'mb-2' }, h('label', { class: 'form-label small', for: 'sjh-c-' + key, text: label }),
            extra.rows ? h('textarea', { id: 'sjh-c-' + key, class: 'form-control form-control-sm', rows: extra.rows, oninput: (e) => { f[key] = e.target.value; }, text: f[key] })
                       : h('input', { id: 'sjh-c-' + key, class: 'form-control form-control-sm', type: extra.type || 'text', value: f[key], oninput: (e) => { f[key] = e.target.value; } }));
        dialog(c ? 'Edit customer' : 'Add customer', h('div', null, field('name', 'Name'), field('email', 'E-mail', { type: 'email' }), field('phone', 'Phone'), field('company', 'Company'), field('tags', 'Tags (comma separated)'), field('notes', 'About them', { rows: 3 })), [
            { label: 'Cancel', kind: 'light' },
            { label: 'Save', kind: 'primary', onClick: async () => {
                try {
                    await api({ action: 'saveCustomer', ...(c ? { id: c.id } : {}), ...f });
                    toast('Saved', 'success'); await load();
                } catch (e) {
                    if (e.name === 'AuthError') throw e;
                    toast(e.code === 'email-exists' ? 'Another customer already has this e-mail address.' : e.code === 'bad-email' ? 'That e-mail address does not look right.' : e.message, 'danger'); return false;
                }
            } }]);
    }

    async function exportCsv() {
        try {
            const all = [];
            for (let offset = 0; offset < 5000; offset += 200) { const r = await api({ action: 'listCustomers', q: st.q, limit: 200, offset }); all.push(...r.customers); if (offset + 200 >= r.total) break; }
            const lines = [['name', 'email', 'phone', 'company', 'tags', 'tickets', 'via', 'first seen', 'last seen'].join(',')].concat(all.map((c) =>
                [c.name, c.email, c.phone, c.company, c.tags, c.tickets, c.sources, c.firstSeen && new Date(c.firstSeen).toISOString(), c.lastSeen && new Date(c.lastSeen).toISOString()].map(csvCell).join(',')));
            download(`customers_${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
            toast(`${all.length} customers exported`, 'success');
        } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); }
    }

    ctx.listeners.add(() => { load().catch(() => {}); });
    await load();
}
