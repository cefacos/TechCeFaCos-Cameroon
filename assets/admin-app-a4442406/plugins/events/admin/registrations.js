/** registrations.js — who registered for one event: status, check-in, notes, add by hand, message everyone, CSV. */
import { h, toast, dialog, csvCell, download, fmtDate } from './dom.js';
import { askConfirm } from './dialog.js';
import { whenText } from './events.js';

const BADGE = { confirmed: 'success', waitlist: 'warning', cancelled: 'secondary' };

export async function registrationsView(root, ctx) {
    const { api } = ctx;
    const events = (await api({ action: 'listEvents', filter: 'all' })).events.sort((a, b) => b.start - a.start);
    if (!events.length) { root.replaceChildren(h('div', { class: 'card card-body text-center text-muted', text: 'Create an event first; its registrations appear here.' })); return; }
    if (!events.some((e) => e.id === ctx.eventId)) ctx.eventId = (events.find((e) => (e.end || e.start) >= Date.now()) || events[0]).id;
    const st = { status: 'all-active', q: '', rows: [], total: 0, event: null, selected: new Set() };
    const pick = h('select', { class: 'form-select form-select-sm', style: { maxWidth: '320px' }, 'aria-label': 'Event', onchange: (e) => { ctx.eventId = e.target.value; st.selected.clear(); load(); } },
        events.map((e) => h('option', { value: e.id, selected: e.id === ctx.eventId, text: `${e.title} — ${whenText(e)}` })));
    const summary = h('div', { class: 'small text-muted my-2' });
    const chips = h('div', { class: 'd-flex flex-wrap gap-1' });
    const bulk = h('div', { class: 'd-flex flex-wrap gap-2 align-items-center my-2 d-none' });
    const body = h('div');
    const search = h('input', { class: 'form-control form-control-sm', type: 'search', placeholder: 'Search name, e-mail, phone…', style: { maxWidth: '220px' }, 'aria-label': 'Search',
        onkeydown: (e) => { if (e.key === 'Enter') { st.q = e.target.value.trim(); load(); } } });
    root.replaceChildren(h('div', { class: 'd-flex flex-wrap gap-2 align-items-center' }, pick, h('div', { class: 'ms-auto d-flex gap-2 flex-wrap' }, search,
        h('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: addDialog }, h('i', { class: 'bi bi-person-plus me-1' }), 'Add'),
        h('button', { class: 'btn btn-sm btn-outline-secondary', type: 'button', onclick: messageDialog }, h('i', { class: 'bi bi-envelope me-1' }), 'Message attendees'),
        h('button', { class: 'btn btn-sm btn-outline-secondary', type: 'button', onclick: exportCsv }, h('i', { class: 'bi bi-download me-1' }), 'CSV'))), summary, chips, bulk, body);

    const FILTERS = [['all-active', 'Active'], ['confirmed', 'Confirmed'], ['waitlist', 'Waiting'], ['cancelled', 'Cancelled'], ['all', 'All']];
    function paintChips() { chips.replaceChildren(...FILTERS.map(([k, l]) => h('button', { type: 'button', class: 'btn btn-sm ' + (st.status === k ? 'btn-primary' : 'btn-outline-secondary'), onclick: () => { st.status = k; load(); } }, l))); }
    const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); } };

    async function load() {
        paintChips();
        const r = await api({ action: 'listRegistrations', event: ctx.eventId, status: st.status === 'all-active' ? undefined : st.status, q: st.q, limit: 500 });
        st.event = r.event; st.rows = r.registrations; st.total = r.total; st.selected.clear();
        const c = r.event.counts;
        summary.textContent = `${c.seats}${r.event.capacity ? ' of ' + r.event.capacity : ''} seats taken · ${c.registrations} registration${c.registrations === 1 ? '' : 's'}` + (c.waiting ? ` · ${c.waiting} waiting` : '') + (c.checkedIn ? ` · ${c.checkedIn} checked in` : '');
        paintBulk(); paint();
    }
    const after = async (msg) => { toast(msg, 'success'); await load(); };

    const chunks = (ids) => { const out = []; for (let i = 0; i < ids.length; i += 200) out.push(ids.slice(i, i + 200)); return out; };          // the script takes 200 at a time: every selected row is sent, in turns

    function paintBulk() {
        const n = st.selected.size; bulk.classList.toggle('d-none', !n);
        bulk.replaceChildren(h('span', { class: 'small', text: `${n} selected` }),
            h('select', { class: 'form-select form-select-sm', style: { width: 'auto' }, 'aria-label': 'Set status', onchange: guard(async (e) => { const v = e.target.value; if (!v) return; let promoted = 0; for (const part of chunks([...st.selected])) { const r = await api({ action: 'setRegStatus', ids: part, status: v, notify: v === 'confirmed' }); promoted += r.promoted || 0; } await after(promoted ? `Done. ${promoted} from the waiting list moved up.` : `Done (${n} registration${n === 1 ? '' : 's'})`); }) },
                h('option', { value: '', text: 'Set status…' }), ['confirmed', 'waitlist', 'cancelled'].map((s) => h('option', { value: s, text: s }))),
            h('button', { class: 'btn btn-sm btn-outline-danger', type: 'button', text: 'Delete', onclick: guard(async () => { if (await askConfirm(`Delete ${n} registration${n === 1 ? '' : 's'} for good?`, { confirmText: 'Delete' })) { for (const part of chunks([...st.selected])) await api({ action: 'deleteRegistrations', ids: part }); await after(`Deleted ${n}`); } }) }));
    }

    function paint() {
        if (!st.rows.length) { body.replaceChildren(h('div', { class: 'card card-body text-center text-muted', text: st.q ? 'No registrations match.' : 'No registrations yet.' })); return; }
        const all = h('input', { type: 'checkbox', class: 'form-check-input', 'aria-label': 'Select all', onchange: (e) => { st.rows.forEach((r) => (e.target.checked ? st.selected.add(r.id) : st.selected.delete(r.id))); paintBulk(); paint(); } });
        all.checked = st.selected.size === st.rows.length;
        body.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'table-responsive' }, h('table', { class: 'table table-hover align-middle mb-0' },
            h('thead', null, h('tr', null, h('th', null, all), ['Name', 'E-mail / phone', 'Seats', 'Status', 'Checked in', 'Registered', 'Notes'].map((x) => h('th', { text: x })))),
            h('tbody', null, st.rows.map((g) => h('tr', null,
                h('td', null, h('input', { type: 'checkbox', class: 'form-check-input', 'aria-label': 'Select', checked: st.selected.has(g.id), onchange: (e) => { if (e.target.checked) st.selected.add(g.id); else st.selected.delete(g.id); paintBulk(); } })),
                h('td', { dir: 'auto', text: g.name }),
                h('td', { class: 'small' }, g.email ? h('div', { dir: 'ltr', text: g.email }) : null, g.phone ? h('div', { dir: 'ltr', text: g.phone }) : null),
                h('td', { text: String(g.seats) }),
                h('td', null, h('span', { class: 'badge text-bg-' + (BADGE[g.status] || 'secondary'), text: g.status })),
                h('td', null, g.status === 'confirmed' ? h('input', { type: 'checkbox', class: 'form-check-input', 'aria-label': 'Checked in', checked: !!g.checkedAt, title: g.checkedAt ? fmtDate(new Date(g.checkedAt).toISOString()) : '', onchange: guard(async (e) => { await api({ action: 'checkIn', id: g.id, on: e.target.checked }); await load(); }) }) : null),
                h('td', { class: 'small text-nowrap', text: fmtDate(new Date(g.created).toISOString()) + (g.source === 'manual' ? ' · by hand' : '') }),
                h('td', null, h('input', { class: 'form-control form-control-sm', style: { minWidth: '9rem' }, value: g.notes, maxlength: 1000, 'aria-label': 'Notes', placeholder: '…', onchange: guard(async (e) => { await api({ action: 'setNotes', id: g.id, notes: e.target.value }); g.notes = e.target.value; toast('Saved', 'success'); }) })))))))));
    }

    function addDialog() {
        const f = { name: '', email: '', phone: '', seats: 1, notes: '', notify: true };
        const field = (k, label, type = 'text') => h('div', { class: 'mb-2' }, h('label', { class: 'form-label small', for: 'sje-a-' + k, text: label }), h('input', { id: 'sje-a-' + k, class: 'form-control form-control-sm', type, value: f[k], min: type === 'number' ? 1 : undefined, oninput: (e) => { f[k] = e.target.value; } }));
        dialog('Add a registration', h('div', null, h('p', { class: 'small text-muted', text: 'For people who sign up by phone or in person. The address is optional.' }), field('name', 'Name'), field('email', 'E-mail', 'email'), field('phone', 'Phone'), field('seats', 'Seats', 'number'), field('notes', 'Notes'),
            h('div', { class: 'form-check' }, h('input', { class: 'form-check-input', type: 'checkbox', id: 'sje-a-notify', checked: true, onchange: (e) => { f.notify = e.target.checked; } }), h('label', { class: 'form-check-label small', for: 'sje-a-notify', text: 'E-mail them a confirmation (needs an address)' }))), [
            { label: 'Cancel', kind: 'light' },
            { label: 'Add', kind: 'primary', onClick: async () => {
                try { const r = await api({ action: 'addRegistration', event: ctx.eventId, ...f, seats: Number(f.seats) || 1 }); await after(r.registration.status === 'waitlist' ? 'Added to the waiting list' : 'Added'); }
                catch (e) { if (e.name === 'AuthError') throw e; toast(({ already: 'That e-mail address is already registered.', 'bad-name': 'Please enter a name.', 'bad-email': 'That e-mail address does not look right.' })[e.code] || e.message, 'danger'); return false; }
            } }]);
    }

    function messageDialog() {
        const f = { subject: '', body: '', status: 'confirmed' };
        const c = st.event.counts;
        const sel = h('select', { class: 'form-select form-select-sm', 'aria-label': 'To', onchange: (e) => { f.status = e.target.value; } }, [['confirmed', `Confirmed attendees (${c.registrations - c.waiting})`], ['waitlist', `The waiting list (${c.waiting})`], ['all', 'Everyone']].map(([v, l]) => h('option', { value: v, text: l })));
        const run = async (test) => {
            if (!f.subject.trim() || !f.body.trim()) { toast('Write a subject and a message.', 'warning'); return false; }
            try {
                const r = await api({ action: 'messageAttendees', event: ctx.eventId, subject: f.subject, body: f.body, status: f.status, test });
                toast(test ? 'A test was sent to you.' : `${r.sent} sent${r.skipped ? `, ${r.skipped} skipped (no address or the daily limit)` : ''}`, 'success');
                return true;
            } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); }
            return false;          // the message stays in the dialog after a failure
        };
        dialog('Message the attendees', h('div', null, h('p', { class: 'small text-muted', text: 'Each person gets their own e-mail in their language settings. Use {name} and {event} in the message. Gmail allows about 100 recipients a day on a free account.' }),
            h('div', { class: 'mb-2' }, h('label', { class: 'form-label small', for: 'sje-m-to', text: 'To' }), sel),
            h('div', { class: 'mb-2' }, h('label', { class: 'form-label small', for: 'sje-m-s', text: 'Subject' }), h('input', { id: 'sje-m-s', class: 'form-control form-control-sm', maxlength: 150, oninput: (e) => { f.subject = e.target.value; } })),
            h('div', null, h('label', { class: 'form-label small', for: 'sje-m-b', text: 'Message' }), h('textarea', { id: 'sje-m-b', class: 'form-control form-control-sm', rows: 6, maxlength: 4000, oninput: (e) => { f.body = e.target.value; } }))), [
            { label: 'Close', kind: 'light' }, { label: 'Send me a test', kind: 'outline-secondary', onClick: () => run(true) }, { label: 'Send to them', kind: 'primary', onClick: async (close) => { if (!(await askConfirm('Send this message now?', { confirmText: 'Send' }))) return false; if (await run(false)) close(); return false; } }]);
    }

    async function exportCsv() {
        try {
            let r = await api({ action: 'listRegistrations', event: ctx.eventId, status: 'all', q: st.q, limit: 500 });
            for (let at = 500; at < Number(r.total) && at < 20000; at += 500) {          // every batch, not only the newest 500
                const more = await api({ action: 'listRegistrations', event: ctx.eventId, status: 'all', q: st.q, limit: 500, offset: at });
                r = { ...r, registrations: r.registrations.concat(more.registrations) };
            }
            const partial = r.registrations.length < Number(r.total);
            const head = ['name', 'email', 'phone', 'seats', 'status', 'checked in', 'registered', 'language', 'source', 'notes'];
            const lines = [head.join(',')].concat(r.registrations.map((g) => [g.name, g.email, g.phone, g.seats, g.status, g.checkedAt && new Date(g.checkedAt).toISOString(), new Date(g.created).toISOString(), g.lang, g.source, g.notes].map(csvCell).join(',')));
            download(`${r.event.title.replace(/[^\w-]+/g, '_')}_registrations.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
            toast(partial ? `${r.registrations.length} of ${r.total} registrations exported: the file is incomplete.` : `${r.registrations.length} registrations exported`, partial ? 'warning' : 'success');
        } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); }
    }

    await load();
}
