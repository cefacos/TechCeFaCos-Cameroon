/** specialist.js — one specialist's page: what they have been booked for, what it brought in, and every appointment. Opened from their name in Reports or their card in Team & hours. Owner only. */
import { listAll } from './list.js';
import { h, csvCell, download } from '../../contact/admin/dom.js';
import { errorText } from './modal.js';
import { niceDate, avatar, statusBadge } from './bookings.js';
import { summary, missedTile, printCopy } from './customer.js';
import { dataTable } from '../../shared/table.js';
import { statTile, statTiles } from '../../shared/tiles.js';


/**
 * Their bookings, newest first. The script has no "by specialist" list, so two are asked for and joined: a search for the name (reaches further back)
 * and the latest ones (finds those made under an earlier name).
 */
export async function specialistBookings(api, who) {
    // the script filters by specialist id first (so a renamed specialist keeps the older appointments), then pages through all of them
    const r = await listAll(api, who.id ? { filter: 'all', agent: who.id } : { filter: 'all', q: who.name });
    const mine = (b) => (who.id ? b.agentId === who.id : b.agentName === who.name);
    return { rows: r.rows.filter(mine).sort((a, b) => b.startAt - a.startAt), cut: r.cut };
}

export function csvOfSpecialist(bookings) {
    const head = ['date', 'time', 'status', 'service', 'customer', 'phone', 'email', 'price', 'currency', 'notes'];
    return [head.join(',')].concat(bookings.map((b) => [b.date, b.time, b.status, b.serviceName, b.name, b.phone, b.email, b.price, b.currency, b.notes].map(csvCell).join(','))).join('\r\n');
}

/** `who` = { id, name } (a name alone is enough: Reports counts by name). */
export async function specialistView(root, ctx, who, onBack) {
    const { api } = ctx;
    const back = h('button', { type: 'button', class: 'btn btn-sm btn-light', onclick: onBack }, h('i', { class: 'bi bi-arrow-left' }), ' Back');
    const page = (...kids) => root.replaceChildren(h('div', { class: 'sjbk-page sjbk-cust' }, h('div', { class: 'mb-3 sjbk-noprint' }, back), ...kids));
    let agent, services, rows, cut;
    try {
        const cfg = await api({ action: 'adminConfig' });
        services = cfg.services;
        agent = cfg.agents.find((a) => (who.id ? a.id === who.id : a.name === who.name)) || null;          // null: removed since
        ({ rows, cut } = await specialistBookings(api, agent || who));
    } catch (e) { if (e.name === 'AuthError') throw e; page(h('div', { class: 'alert alert-danger', text: errorText(e.code) })); return; }

    const name = (agent || who).name, now = Date.now();
    const s = summary(rows, name, now);
    const kept = rows.filter((b) => b.status !== 'cancelled' && b.status !== 'no_show');
    const done = kept.filter((b) => b.status === 'completed' || (b.status === 'confirmed' && b.endAt < now));
    const coming = kept.filter((b) => (b.status === 'confirmed' || b.status === 'pending') && b.endAt >= now).sort((a, b) => a.startAt - b.startAt);
    const people = new Set(done.map((b) => String(b.phone || b.email || b.name).toLowerCase())).size;
    const offers = agent ? (agent.serviceIds || []).map((id) => services.find((x) => x.id === id)?.name).filter(Boolean) : [];
    const first = done.length ? done[done.length - 1].date : '', last = done.length ? done[0].date : '';

    const button = (icon, label, onclick) => h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', onclick }, h('i', { class: 'bi bi-' + icon }), ' ' + label);
    const face = () => {
        if (!agent || !/^(https:\/\/|data:image\/)/.test(agent.photoUrl || '')) return avatar(name, true);
        return h('span', { class: 'sjbk-avatar' }, h('img', { src: agent.photoUrl, alt: '', referrerpolicy: 'no-referrer' }));
    };
    const customer = (b) => (ctx.openCustomer ? h('button', { type: 'button', class: 'sjbk-who', title: 'See this customer', onclick: () => ctx.openCustomer(b) }, b.name) : b.name);

    const history = rows.length ? dataTable(h('table', null,
        h('thead', null, h('tr', null, ['When', 'Customer', 'Service', 'Price', 'Status'].map((t) => h('th', { text: t })))),
        h('tbody', null, rows.map((b) => h('tr', null,
            h('td', { class: 'text-nowrap', 'data-sort': `${b.date} ${b.time}` }, niceDate(b.date), h('div', { class: 'small text-muted', text: `${b.date.slice(0, 4)}, ${b.time}` })),
            h('td', { dir: 'auto' }, customer(b), h('div', { class: 'small text-muted', text: b.phone })),
            h('td', { dir: 'auto', text: b.serviceName }),
            h('td', { class: 'text-nowrap', 'data-sort': b.price || '', text: b.price ? `${b.price} ${b.currency || ''}`.trim() : '—' }),
            h('td', null, statusBadge(b.status), b.cancelledBy ? h('div', { class: 'small text-muted', text: 'by ' + b.cancelledBy }) : null))))))
        : h('p', { class: 'small text-muted', text: 'No bookings yet.' });

    page(
        h('div', { class: 'd-flex align-items-center gap-3 flex-wrap mb-3' }, face(),
            h('div', { class: 'me-auto', style: { flex: '1 1 220px', minWidth: '0' } }, h('h5', { class: 'mb-0', dir: 'auto', text: name }),
                h('div', { class: 'small text-muted', dir: 'auto', text: agent ? [agent.title, agent.email].filter(Boolean).join(' · ') : 'No longer on the team' }),
                offers.length ? h('div', { class: 'small text-muted', dir: 'auto', text: 'Offers: ' + offers.join(', ') }) : null,
                h('div', { class: 'small text-muted', dir: 'auto', text: [first && 'First appointment ' + niceDate(first), last && 'Last ' + niceDate(last), s.service && 'Most booked: ' + s.service].filter(Boolean).join(' · ') })),
            h('div', { class: 'd-flex gap-1 flex-wrap sjbk-noprint' },
                agent && agent.email ? h('a', { class: 'btn btn-sm btn-outline-primary', href: 'mailto:' + agent.email }, h('i', { class: 'bi bi-envelope' }), ' E-mail') : null,
                button('download', 'CSV', () => download(`specialist_${String(name).replace(/[^\p{L}\p{N}]+/gu, '_')}.csv`, '﻿' + csvOfSpecialist(rows), 'text/csv;charset=utf-8')),
                button('printer', 'Print', (e) => printCopy(e.target.closest('.sjbk-cust'))))),
        statTiles(
            statTile('check2-circle', 'blue', 'Visits', done.length, `${people} customer${people === 1 ? '' : 's'}`),
            statTile('cash-stack', 'teal', 'Takings', s.spent, 'from visits so far'),
            statTile('calendar-event', 'violet', 'Coming', coming.length, coming.length ? 'next ' + niceDate(coming[0].date) : 'nothing booked'),
            missedTile(rows.filter((b) => b.status === 'cancelled').length, rows.filter((b) => b.status === 'no_show').length)),
        h('h6', { text: `Appointments (${rows.length})` }), history,
        cut ? h('p', { class: 'small text-muted', text: `Some appointments could not be loaded.` }) : null);
}
