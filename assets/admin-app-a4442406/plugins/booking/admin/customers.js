/** customers.js — the people behind the bookings: visits, cancellations, no-shows, and the owner's own notes and tags. Owner only. */
import { h } from '../../contact/admin/dom.js';
import { errorText } from './modal.js';
import { niceDate } from './bookings.js';
import { missedTile } from './customer.js';
import { statTile, statTiles } from '../../shared/tiles.js';
import { dataTable } from '../../shared/table.js';

export async function customersView(root, ctx) {
    const { api } = ctx;
    const st = { q: ctx.customerQuery || '', all: [], list: [] };          // the search is still there after Back
    const sort = ctx.customerSort || (ctx.customerSort = {});             // and so is the column the table is sorted by
    const CAP = 300;                                                     // the script sends this many at most (listCustomers_)
    let asked = 0, timer = null;
    const search = h('input', { class: 'form-control form-control-sm', type: 'search', placeholder: 'Search name, phone, e-mail, tag…', value: st.q, 'aria-label': 'Search customers', oninput: (e) => { st.q = ctx.customerQuery = e.target.value.trim(); find(); } });
    const table = h('div');
    const stats = h('div', { hidden: true });
    root.replaceChildren(h('div', { class: 'sjbk-page' }, h('div', { class: 'd-flex align-items-center gap-2 mb-3 flex-wrap' }, h('h5', { class: 'mb-0 me-auto', text: 'Customers' }), h('div', { style: { minWidth: '240px' } }, search)),
        stats, table, h('p',{ class: 'small text-muted mt-3', text: 'There is no sign-up: people who book with the same phone number (or e-mail address) are shown as one customer. Notes and tags are yours alone; customers never see them.' })));

    const matching = (list) => { const q = st.q.toLowerCase(); return q ? list.filter((c) => `${c.name} ${c.phone} ${c.email} ${c.tags.join(' ')}`.toLowerCase().includes(q)) : list; };
    /** While typing: the loaded customers are filtered at once. With more customers than one answer holds, the script is asked too, after a short pause. */
    function find() {
        clearTimeout(timer);
        const mine = ++asked;                                             // an answer to an older search is ignored
        st.list = matching(st.all); paint();
        if (st.all.length < CAP || !st.q) return;
        timer = setTimeout(async () => {
            try { const r = await api({ action: 'listCustomers', q: st.q }); if (mine === asked && table.isConnected) { st.list = r.customers; paint(); } }
            catch (e) { if (e.name !== 'AuthError' && mine === asked) table.prepend(h('div', { class: 'alert alert-warning', text: errorText(e.code) })); }
        }, 350);
    }
    async function load() {
        table.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
        try { st.all = (await api({ action: 'listCustomers', q: '' })).customers; } catch (e) { if (e.name === 'AuthError') throw e; table.replaceChildren(h('div', { class: 'alert alert-danger', text: errorText(e.code) })); return; }
        find();
    }
    /** Totals of everyone listed (so a search shows the totals of what it found). */
    function paintStats() {
        const month = String(ctx.info.today || new Date().toISOString().slice(0, 10)).slice(0, 7);
        const sum = (k) => st.list.reduce((n, c) => n + c[k], 0);
        const count = (test) => st.list.filter(test).length;
        stats.hidden = !st.list.length;
        stats.replaceChildren(statTiles(statTile('people', 'blue', 'Customers', st.list.length, `${count((c) => c.first.startsWith(month))} new this month`),
            statTile('check2-circle', 'teal', 'Visits', sum('visits'), `${count((c) => c.visits > 1)} came back`),
            statTile('calendar-event', 'violet', 'Booked ahead', count((c) => c.next), 'customers'), missedTile(sum('cancelled'), sum('noShows'))));
    }
    function paint() {
        paintStats();
        if (!st.list.length) { table.replaceChildren(h('p', { class: 'text-muted', text: st.q ? 'No customer matches.' : 'No customers yet. They appear with the first booking.' })); return; }
        table.replaceChildren(dataTable(h('table', null,
            h('thead', null, h('tr', null, ['Customer', 'Visits', 'Cancelled', 'No-shows', 'Last visit', 'Next', 'Tags'].map((t) => h('th', { text: t })))),
            h('tbody', null, st.list.map((c) => h('tr', { style: { cursor: 'pointer' }, onclick: () => ctx.openCustomer(c) },
                h('td', null, h('div', { class: 'fw-semibold', dir: 'auto' }, h('button', { type: 'button', class: 'sjbk-who', title: 'See this customer' }, c.name)), h('div', { class: 'small text-muted', text: [c.phone, c.email].filter(Boolean).join(' · ') })),
                h('td', { text: String(c.visits) }), h('td', { text: String(c.cancelled) }), h('td', { class: c.noShows ? 'text-danger' : '', text: String(c.noShows) }),
                h('td', { 'data-sort': c.last || '', text: c.last ? niceDate(c.last) : '—' }), h('td', { 'data-sort': c.next || '', text: c.next ? niceDate(c.next) : '—' }),
                h('td', null, c.tags.map((t) => h('span', { class: 'badge text-bg-secondary me-1', text: t }))))))), { sort }));
    }
    await load();
}
