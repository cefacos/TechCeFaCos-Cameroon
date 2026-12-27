/** customer.js — one customer's page: how to reach them, what they have booked and spent, and the owner's private notes. Opened by clicking a name anywhere. Owner only. */
import { listAll } from './list.js';
import { h, toast, csvCell, download } from '../../contact/admin/dom.js';
import { errorText } from './modal.js';
import { niceDate, avatar, statusBadge } from './bookings.js';
import { dataTable } from '../../shared/table.js';
import { statTile, statTiles } from '../../shared/tiles.js';

const digits = (s) => String(s || '').replace(/\D/g, '');
const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

/** The customer a booking belongs to, grouped as the script does it (customerKey_ in Customers.gs): phone, else e-mail, else name. */
export async function findCustomer(api, booking) {
    const tail = digits(booking.phone).length >= 7 ? digits(booking.phone).slice(-9) : '';
    const { customers } = await api({ action: 'listCustomers', q: tail ? '' : booking.email || booking.name });
    if (tail) {
        const hit = customers.find((c) => c.key === 'p' + tail);
        if (hit) return hit;
        return (await api({ action: 'listCustomers', q: booking.name })).customers.find((c) => c.key === 'p' + tail) || null;          // the list holds 300 at most
    }
    return customers.find((c) => c.key[0] === (booking.email ? 'e' : 'n') && (booking.email ? same(c.email, booking.email) : same(c.name, booking.name))) || null;
}

/** Totals the list does not carry: money per currency (completed visits, at the listed price), the usual service and specialist, other names on the same number. */
export function summary(bookings, name, now = Date.now()) {
    const kept = bookings.filter((b) => b.status !== 'cancelled' && b.status !== 'no_show');
    const spent = {};
    kept.filter((b) => b.status === 'completed' || (b.status === 'confirmed' && b.endAt < now)).forEach((b) => { if (b.price) spent[b.currency || ''] = (spent[b.currency || ''] || 0) + Number(b.price); });
    const most = (k) => { const n = {}; kept.forEach((b) => { n[b[k]] = (n[b[k]] || 0) + 1; }); return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || ''; };
    return {
        spent: Object.entries(spent).map(([cur, v]) => `${Math.round(v * 100) / 100} ${cur}`.trim()).join(' + ') || '0',
        service: most('serviceName'), agent: most('agentName'),
        otherNames: [...new Set(bookings.map((b) => b.name).filter((x) => x && !same(x, name)))],
    };
}

export function csvOf(bookings) {
    const head = ['date', 'time', 'status', 'service', 'specialist', 'price', 'currency', 'notes', 'answers'];
    return [head.join(',')].concat(bookings.map((b) => [b.date, b.time, b.status, b.serviceName, b.agentName, b.price, b.currency, b.notes, (b.answers || []).map((a) => `${a.q}: ${a.a}`).join('; ')].map(csvCell).join(','))).join('\r\n');
}

/** Cancellations and no-shows as one figure. */
export const missedTile = (cancelled, noShows) => statTile('x-circle', cancelled + noShows ? 'amber' : 'slate', 'Missed', cancelled + noShows,
    `${cancelled} cancelled, ${noShows} no-show${noShows === 1 ? '' : 's'}`);

export function printCopy(node) {
    const copy = h('div', { class: 'sjbk-printcopy' }, node.cloneNode(true));
    document.body.append(copy);
    document.body.classList.add('sjbk-printing');
    const done = () => { copy.remove(); document.body.classList.remove('sjbk-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
}

/** `from` is a customer row from the list, or a booking whose customer is wanted. */
export async function customerView(root, ctx, from, onBack) {
    const { api } = ctx;
    const back = h('button', { type: 'button', class: 'btn btn-sm btn-light', onclick: onBack }, h('i', { class: 'bi bi-arrow-left' }), ' Back');
    const page = (...kids) => root.replaceChildren(h('div', { class: 'sjbk-page sjbk-cust' }, h('div', { class: 'mb-3 sjbk-noprint' }, back), ...kids));
    let c, rows;
    try {
        c = from.key ? from : await findCustomer(api, from);
        if (!c) { page(h('p', { class: 'text-muted', text: 'This customer was not found. Their bookings may have been removed.' })); return; }
        rows = (await listAll(api, { filter: 'all', customer: c.key })).rows;          // every visit, not the latest 500
    } catch (e) { if (e.name === 'AuthError') throw e; page(h('div', { class: 'alert alert-danger', text: errorText(e.code) })); return; }
    const s = summary(rows, c.name);

    const link = (icon, label, href) => h('a', { class: 'btn btn-sm btn-outline-primary', href, target: href.startsWith('http') ? '_blank' : null, rel: 'noopener' }, h('i', { class: 'bi bi-' + icon }), ' ' + label);
    const button = (icon, label, onclick) => h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', onclick }, h('i', { class: 'bi bi-' + icon }), ' ' + label);

    const notes = h('textarea', { class: 'form-control', rows: 3, maxlength: 1000, 'aria-label': 'Notes', placeholder: 'Prefers mornings, allergic to …' }, c.notes);
    const tags = h('input', { class: 'form-control form-control-sm', type: 'text', 'aria-label': 'Tags', value: c.tags.join(', '), placeholder: 'VIP, regular' });
    const save = h('button', { type: 'button', class: 'btn btn-primary btn-sm mt-2 sjbk-noprint', text: 'Save', onclick: async () => {
        save.disabled = true;
        try { const r = await api({ action: 'saveCustomer', key: c.key, notes: notes.value, tags: tags.value.split(/[,;]+/).map((x) => x.trim()).filter(Boolean) }); c.notes = r.notes; c.tags = r.tags; notes.textContent = r.notes; tags.setAttribute('value', r.tags.join(', ')); toast('Saved', 'success'); }
        catch (e) { if (e.name === 'AuthError') throw e; toast(errorText(e.code), 'danger'); } finally { save.disabled = false; }
    } });

    const detail = (b) => [b.notes, ...(b.answers || []).map((a) => `${a.q}: ${a.a}`)].filter(Boolean).join(' · ');
    const history = rows.length ? dataTable(h('table', null,
        h('thead', null, h('tr', null, ['When', 'Service', 'Price', 'Status'].map((t) => h('th', { text: t })))),
        h('tbody', null, rows.map((b) => h('tr', null,
            h('td', { 'data-sort': `${b.date} ${b.time}` }, `${niceDate(b.date)} ${b.date.slice(0, 4)}, ${b.time}`, h('div', { class: 'small text-muted', text: b.source === 'admin' ? 'by you' : 'online' })),
            h('td', { dir: 'auto' }, b.serviceName, h('div', { class: 'small', text: b.agentName }), detail(b) ? h('div', { class: 'small text-muted', dir: 'auto', text: detail(b) }) : null),
            h('td', { class: 'text-nowrap', 'data-sort': b.price || '', text: b.price ? `${b.price} ${b.currency || ''}`.trim() : '—' }),
            h('td', null, statusBadge(b.status), b.cancelledBy ? h('div', { class: 'small text-muted', text: 'by ' + b.cancelledBy }) : null))))))
        : h('p', { class: 'small text-muted', text: 'No bookings.' });

    const wa = digits(c.phone);
    page(
        h('div', { class: 'd-flex align-items-center gap-3 flex-wrap mb-3' }, avatar(c.name, true),
            h('div', { class: 'me-auto', style: { flex: '1 1 220px', minWidth: '0' } }, h('h5', { class: 'mb-0', dir: 'auto', text: c.name }), h('div', { class: 'small text-muted', text: [c.phone, c.email].filter(Boolean).join(' · ') }),
                s.otherNames.length ? h('div', { class: 'small text-muted', dir: 'auto', text: 'Also booked as: ' + s.otherNames.join(', ') }) : null,
                h('div', { class: 'small text-muted', dir: 'auto', text: [c.first && 'First booking ' + niceDate(c.first), c.last && 'Last visit ' + niceDate(c.last), s.service && `Usual: ${s.service}${s.agent ? ' with ' + s.agent : ''}`].filter(Boolean).join(' · ') })),
            h('div', { class: 'd-flex gap-1 flex-wrap sjbk-noprint' },
                wa ? link('telephone', 'Call', 'tel:' + c.phone.replace(/[^\d+]/g, '')) : null, wa ? link('whatsapp', 'WhatsApp', 'https://wa.me/' + wa) : null, c.email ? link('envelope', 'E-mail', 'mailto:' + c.email) : null,
                button('plus-lg', 'New booking', () => ctx.bookFor({ name: c.name, phone: c.phone, email: c.email })),
                button('download', 'CSV', () => download(`customer_${wa || 'bookings'}.csv`, '﻿' + csvOf(rows), 'text/csv;charset=utf-8')),
                button('printer', 'Print', (e) => printCopy(e.target.closest('.sjbk-cust'))))),
        statTiles(
            statTile('check2-circle', 'blue', 'Visits', c.visits, 'completed'), statTile('cash-stack', 'teal', 'Total spent', s.spent, 'at listed prices'),
            statTile('calendar-event', 'violet', 'Next visit', c.next ? niceDate(c.next) : '—', c.next ? '' : 'nothing booked'), missedTile(c.cancelled, c.noShows)),
        h('div', { class: 'row g-3 mb-3' }, h('div', { class: 'col-md-8' }, h('label', { class: 'form-label small', text: 'Notes (private)' }), notes),
            h('div', { class: 'col-md-4' }, h('label', { class: 'form-label small', text: 'Tags (comma separated)' }), tags, save)),
        h('h6', { text: `Bookings (${rows.length})` }), history);
}
