/** calendar.js — a week at a glance: every open booking by day and specialist, with arrows to other weeks. Everyone who may sign in can see it. */
import { h, toast } from '../../contact/admin/dom.js';
import { errorText } from './modal.js';
import { niceDate } from './bookings.js';
import { statTile, statTiles } from '../../shared/tiles.js';

const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
/** Monday of the week that holds `d`. */
export const weekStart = (d) => { const t = new Date(d + 'T00:00:00Z'); return addDays(d, -((t.getUTCDay() + 6) % 7)); };

export async function calendarView(root, ctx) {
    const { api } = ctx;
    const today = ctx.info.today || new Date().toISOString().slice(0, 10);
    let from = weekStart(today);
    const grid = h('div', { class: 'sjbk-week' });
    const label = h('span', { class: 'fw-semibold' });
    const stats = h('div');
    /** The week's figures (cancelled bookings are not in `rows`). */
    function paintStats(rows) {
        const money = {};
        rows.filter((b) => b.status !== 'no_show' && b.price).forEach((b) => { money[b.currency || ''] = (money[b.currency || ''] || 0) + Number(b.price); });
        const todays = rows.filter((b) => b.date === today).length, pending = rows.filter((b) => b.status === 'pending').length;
        stats.replaceChildren(statTiles(statTile('calendar-week', 'blue', 'Bookings', rows.length, `${todays} today`),
            statTile('hourglass-split', pending ? 'amber' : 'slate', 'Waiting for me', pending, 'to confirm'),
            statTile('check2-circle', 'teal', 'Done', rows.filter((b) => b.status === 'completed').length, 'marked completed'),
            statTile('cash-stack', 'violet', 'Takings', Object.entries(money).map(([c, v]) => `${Math.round(v * 100) / 100} ${c}`.trim()).join(' + ') || '0', 'at listed prices')));
    }
    root.replaceChildren(h('div', { class: 'sjbk-page' }, h('div', { class: 'd-flex align-items-center gap-2 mb-3 flex-wrap' }, h('h5', { class: 'mb-0 me-auto', text: 'Week' }),
        h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', 'aria-label': 'Previous week', onclick: () => { from = addDays(from, -7); load(); } }, '‹'), label,
        h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', 'aria-label': 'Next week', onclick: () => { from = addDays(from, 7); load(); } }, '›'),
        h('button', { type: 'button', class: 'btn btn-sm btn-outline-primary', text: 'This week', onclick: () => { from = weekStart(today); load(); } })), stats, grid));
    let seq = 0;
    async function load() {
        const mine = ++seq, asked = from;
        const to = addDays(from, 6);
        label.textContent = `${niceDate(from)} – ${niceDate(to)}`;
        grid.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
        let rows;
        let total = 0;
        try { const resp = await api({ action: 'listBookings', filter: 'range', from, to, limit: 500 }); rows = resp.bookings; total = Number(resp.total) || rows.length; } catch (e) { if (e.name === 'AuthError') throw e; grid.replaceChildren(h('div', { class: 'alert alert-danger', text: errorText(e.code) })); return; }
        if (mine !== seq || asked !== from) return;          // another week was chosen meanwhile: this answer is for a week no longer shown
        paintStats(rows);
        if (total > rows.length) toast(`This week has ${total} appointments: only the first ${rows.length} are shown, and the figures count only those.`, 'warning');
        grid.replaceChildren(...Array.from({ length: 7 }, (_, i) => {
            const d = addDays(from, i), day = rows.filter((b) => b.date === d).sort((a, b) => a.startAt - b.startAt);
            return h('div', { class: 'sjbk-weekday' + (d === today ? ' today' : '') }, h('div', { class: 'sjbk-weekhead', text: niceDate(d) }),
                ...(day.length ? day.map((b) => h('div', { class: 'sjbk-weekitem sjbk-st-' + b.status },
                    h('b', { text: b.time }), ' ', ctx.openCustomer ? h('button', { type: 'button', class: 'sjbk-who', dir: 'auto', title: 'See this customer', onclick: () => ctx.openCustomer(b) }, b.name) : h('span', { dir: 'auto', text: b.name }), h('div', { class: 'small text-muted', dir: 'auto', text: `${b.serviceName} · ${b.agentName}` }))) : [h('div', { class: 'small text-muted', text: '—' })]));
        }));
    }
    await load();
}
