/** reports.js — counts and takings for a date range, straight from the bookings sheet. Owner only. */
import { listAll } from './list.js';
import { h, toast, csvCell, download } from '../../contact/admin/dom.js';
import { errorText } from './modal.js';
import { missedTile } from './customer.js';
import { niceDate, statusBadge } from './bookings.js';
import { statTile, statTiles, pickable } from '../../shared/tiles.js';
import { dataTable } from '../../shared/table.js';

const iso = (d) => d.toISOString().slice(0, 10);
/** A cell that starts with = @ or a sign followed by a non-digit would run as a formula when the CSV is opened in Excel or Sheets: a text marker goes in front. */
const safeCell = (v) => csvCell(typeof v === 'string' && /^(?:[=@\t\r]|[+-](?![\d\s]))/.test(v) ? "'" + v : v);

export async function reportsView(root, ctx) {
    const { api } = ctx;
    const today = ctx.info.today || iso(new Date());
    const ym = today.slice(0, 7);
    const st = ctx.report || (ctx.report = { from: ym + '-01', to: iso(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0))), picked: '' });
    const out = h('div');
    const from = h('input', { class: 'form-control form-control-sm sjbk-date', type: 'date', value: st.from, 'aria-label': 'From', oninput: (e) => { st.from = e.target.value; } });
    const to = h('input', { class: 'form-control form-control-sm sjbk-date', type: 'date', value: st.to, 'aria-label': 'To', oninput: (e) => { st.to = e.target.value; } });
    const preset = (label, days) => h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', text: label, onclick: () => {
        const end = new Date(today + 'T00:00:00Z'), start = new Date(end); start.setUTCDate(start.getUTCDate() - (days - 1));          // both ends count: "last 7 days" is seven dates, today included
        st.from = iso(start); st.to = today; from.value = st.from; to.value = st.to; run();
    } });
    const sorts = { service: {}, agent: {} };
    const specialistCell = (name, id) => (ctx.openSpecialist ? h('button', { type: 'button', class: 'sjbk-who', title: 'See this specialist', onclick: () => ctx.openSpecialist({ id, name }) }, name) : name);
    const table = (title, first, obj, sort, cell = (k) => k) => h('div', null, h('h6', { text: title }),
        Object.keys(obj).length ? dataTable(h('table', null, h('thead', null, h('tr', null, [first, 'Bookings', 'Takings'].map((t) => h('th', { text: t })))),
            h('tbody', null, Object.entries(obj).sort((a, b) => b[1].count - a[1].count).map(([k, v]) => h('tr', null, h('td', { dir: 'auto' }, cell(k)), h('td', { text: String(v.count) }), h('td', { text: String(v.revenue) }))))), { sort })
            : h('p', { class: 'text-muted small', text: 'Nothing in this range.' }));

    /** The bookings behind each card, counted the way the script counts them (buildReport_). */
    const PICKS = {
        all: ['All bookings', () => true],
        kept: ['Confirmed or done', (b) => b.status === 'confirmed' || b.status === 'completed'],
        missed: ['Cancelled and no-shows', (b) => b.status === 'cancelled' || b.status === 'no_show'],
        money: ['Bookings that make up the takings', (b) => b.status !== 'cancelled' && b.status !== 'no_show' && Number(b.price) > 0],
    };
    const pickedSort = {};

    function bookingsTable(rows) {
        const nameCell = (b) => (ctx.openCustomer ? h('button', { type: 'button', class: 'sjbk-who', title: 'See this customer', onclick: () => ctx.openCustomer(b) }, b.name) : b.name);
        return dataTable(h('table', null, h('thead', null, h('tr', null, ['When', 'Customer', 'Service', 'Specialist', 'Price', 'Status'].map((t) => h('th', { text: t })))),
            h('tbody', null, rows.map((b) => h('tr', null,
                h('td', { class: 'text-nowrap', 'data-sort': `${b.date} ${b.time}`, text: `${niceDate(b.date)} ${b.time}` }),
                h('td', { dir: 'auto' }, nameCell(b), h('div', { class: 'small text-muted', text: b.phone })),
                h('td', { dir: 'auto', text: b.serviceName }), h('td', { dir: 'auto' }, specialistCell(b.agentName, b.agentId)),
                h('td', { class: 'text-nowrap', 'data-sort': String(Number(b.price) || 0), text: b.price ? `${b.price} ${b.currency || ''}`.trim() : '—' }),
                h('td', null, statusBadge(b.status)))))), { sort: pickedSort });
    }

    /** The cards and, under them, the table of the one clicked. The bookings are asked for on the first click only. */
    function cards(r, days, range) {
        const top = h('div'), detail = h('div');
        let asked = null;
        const fetchRows = () => (asked ||= listAll(api, { filter: 'all', from: range.from, to: range.to })          // the date range is applied by the script, before any limit
            .then((x) => ({ rows: x.rows, cut: x.cut }))
            .catch((e) => { asked = null; throw e; }));
        async function showDetail() {
            const key = st.picked;
            if (!key) { detail.replaceChildren(); return; }
            detail.replaceChildren(h('p', { class: 'text-muted small', text: 'Loading…' }));
            try {
                const { rows, cut } = await fetchRows();
                if (key !== st.picked) return;                      // another card was clicked meanwhile
                const [title, keep] = PICKS[key], list = rows.filter(keep);
                detail.replaceChildren(h('div', { class: 'mb-3' }, h('h6', { text: `${title} (${list.length})` }),
                    list.length ? bookingsTable(list) : h('p', { class: 'text-muted small', text: 'Nothing in this range.' }),
                    cut ? h('div', { class: 'small text-muted mt-1', text: 'Some bookings in this range are not listed here; the figures above count them all.' }) : ''));
            } catch (e) { if (e.name === 'AuthError') throw e; if (key === st.picked) detail.replaceChildren(h('div', { class: 'alert alert-warning small', text: errorText(e.code) })); }
        }
        function paintCards(focus) {
            const tiles = [['all', statTile('calendar-check', 'blue', 'Bookings', r.total, `${days.length} day${days.length === 1 ? '' : 's'} with bookings`)],
                ['kept', statTile('check2-circle', 'teal', 'Confirmed or done', (r.byStatus.confirmed || 0) + (r.byStatus.completed || 0), `${r.byStatus.pending || 0} waiting`)],
                ['missed', missedTile(r.byStatus.cancelled || 0, r.byStatus.no_show || 0)],
                ['money', statTile('cash-stack', 'violet', 'Takings', r.revenue, 'in this range')]]
                .map(([key, tile]) => pickable(tile, st.picked === key, () => { st.picked = st.picked === key ? '' : key; paintCards(key); showDetail(); }));
            top.replaceChildren(statTiles(...tiles));
            if (focus) tiles[Object.keys(PICKS).indexOf(focus)].focus();          // the cards were redrawn: keep the keyboard where it was
        }
        paintCards();
        showDetail();
        return [top, detail];
    }

    let runSeq = 0;
    async function run() {
        const mine = ++runSeq;
        out.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
        try {
            const range = { from: st.from, to: st.to };
            const { report: r } = await api({ action: 'report', ...range });
            if (mine !== runSeq) return;          // a newer range was asked for meanwhile
            const days = Object.entries(r.byDay).sort(), top = Math.max(1, ...days.map(([, n]) => n));
            out.replaceChildren(
                ...cards(r, days, range),
                h('div', { class: 'sjbk-pair' }, table('By service', 'Service', r.byService, sorts.service), table('By specialist', 'Specialist', r.byAgent, sorts.agent, (name) => specialistCell(name))),
                h('h6', { class: 'mt-3', text: 'Bookings per day' }),
                days.length ? h('div', null, days.map(([d, n]) => h('div', { class: 'd-flex align-items-center gap-2 small' }, h('span', { style: { width: '90px' }, text: d }), h('span', { class: 'sjbk-bar', style: { width: Math.round((n / top) * 60) + '%' } }), h('span', { text: String(n) })))) : h('p', { class: 'text-muted small', text: 'Nothing in this range.' }));
        } catch (e) { if (e.name === 'AuthError') throw e; if (mine === runSeq) out.replaceChildren(h('div', { class: 'alert alert-warning', text: errorText(e.code) })); }
    }

    async function exportCsv() {
        try {
            const r = await listAll(api, { filter: 'all', from: st.from, to: st.to });
            const rows = r.rows;
            if (r.cut) toast('The export is incomplete: too many bookings in this range. Choose a shorter range.', 'warning');
            const head = ['date', 'time', 'status', 'service', 'agent', 'customer', 'phone', 'email', 'price', 'currency', 'notes', 'source'];
            const lines = [head.join(',')].concat(rows.map((b) => [b.date, b.time, b.status, b.serviceName, b.agentName, b.name, b.phone, b.email, b.price, b.currency, b.notes, b.source].map(safeCell).join(',')));
            download(`bookings_${st.from}_${st.to}.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');         // BOM: Arabic opens correctly in Excel
            toast(`${rows.length} bookings exported`, 'success');
        } catch (e) { if (e.name === 'AuthError') throw e; toast(errorText(e.code), 'danger'); }
    }

    root.replaceChildren(h('div', { class: 'sjbk-page' },
        h('div', { class: 'd-flex align-items-center gap-2 mb-2 flex-wrap' }, h('h5', { class: 'mb-0 me-auto', text: 'Reports' }),
            preset('Last 7 days', 7), preset('Last 30 days', 30),
            h('button', { type: 'button', class: 'btn btn-outline-secondary btn-sm', text: 'Export CSV', onclick: exportCsv })),
        h('div', { class: 'd-flex align-items-center gap-2 mb-3 flex-wrap' }, from, h('span', { class: 'text-muted', 'aria-hidden': 'true', text: '–' }), to,
            h('button', { type: 'button', class: 'btn btn-primary btn-sm', text: 'Show', onclick: run })), out));
    await run();
}
