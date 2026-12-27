/** stats.js — how an event is doing: registrations per day, seats against capacity, waiting list, check-ins. */
import { h } from './dom.js';
import { lineChart, bars } from './charts.js';
import { whenText } from './events.js';

const card = (label, n, sub) => h('div', { class: 'sje-card' }, h('div', { class: 'sje-card-n', text: String(n) }), h('div', { class: 'sje-card-l', text: label }), sub ? h('div', { class: 'small text-muted', text: sub }) : null);

export async function statsView(root, ctx) {
    const { api } = ctx;
    const events = (await api({ action: 'listEvents', filter: 'all' })).events.sort((a, b) => b.start - a.start);
    if (!events.length) { root.replaceChildren(h('div', { class: 'card card-body text-center text-muted', text: 'Statistics appear once you have an event.' })); return; }
    if (!events.some((e) => e.id === ctx.eventId)) ctx.eventId = (events.find((e) => (e.end || e.start) >= Date.now()) || events[0]).id;
    let days = 60;
    const body = h('div');
    const pick = h('select', { class: 'form-select form-select-sm', style: { maxWidth: '320px' }, 'aria-label': 'Event', onchange: (e) => { ctx.eventId = e.target.value; load(); } }, events.map((e) => h('option', { value: e.id, selected: e.id === ctx.eventId, text: `${e.title} — ${whenText(e)}` })));
    const range = h('select', { class: 'form-select form-select-sm', style: { width: 'auto' }, 'aria-label': 'Period', onchange: (e) => { days = Number(e.target.value); load(); } }, [[30, 'Last 30 days'], [60, 'Last 60 days'], [120, 'Last 120 days']].map(([v, l]) => h('option', { value: v, selected: v === days, text: l })));
    root.replaceChildren(h('div', { class: 'd-flex flex-wrap gap-2 align-items-center mb-3' }, pick, range), body);
    async function load() {
        body.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
        const s = (await api({ action: 'stats', event: ctx.eventId, days })).stats;
        body.replaceChildren(
            h('div', { class: 'sje-cards' }, card('Seats taken', s.seats, s.capacity ? `of ${s.capacity}` : 'no limit'), card('Full', s.fill == null ? '—' : s.fill + '%'), card('Registrations', s.total - s.cancelled), card('Waiting', s.waiting), card('Checked in', s.checkedIn), card('Cancelled', s.cancelled)),
            h('div', { class: 'card card-body mb-3' }, h('h6', { text: 'Registrations per day' }), s.total ? lineChart(s.byDay) : h('p', { class: 'text-muted small mb-0', text: 'No registrations yet.' })),
            h('div', { class: 'row g-3' },
                h('div', { class: 'col-md-6' }, h('div', { class: 'card card-body h-100' }, h('h6', { text: 'By language' }), Object.keys(s.byLang).length ? bars(Object.entries(s.byLang).map(([name, n]) => ({ name, n })), s.total - s.cancelled) : h('p', { class: 'text-muted small mb-0', text: '—' }))),
                h('div', { class: 'col-md-6' }, h('div', { class: 'card card-body h-100' }, h('h6', { text: 'How they registered' }), Object.keys(s.bySource).length ? bars(Object.entries(s.bySource).map(([name, n]) => ({ name: name === 'web' ? 'On the website' : 'By hand', n })), s.total - s.cancelled) : h('p', { class: 'text-muted small mb-0', text: '—' })))));
    }
    await load();
}
