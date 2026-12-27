/** stats.js — statistics from the submissions: today / 7 / 30 days, a per-day chart, status, page and language, and the answers to every choice and rating question. Inline SVG, no chart library. */
import { h } from './dom.js';
import { formPicker, emptyState } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, ...kids) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); kids.forEach((k2) => k2 && el.append(k2)); return el; };

/** A line/area chart of {d, n} points. Labels: first, middle and last day; y axis: 0 and the maximum. */
export function lineChart(points, { width = 640, height = 180 } = {}) {
    const pad = { l: 34, r: 10, t: 10, b: 24 };
    const max = Math.max(1, ...points.map((p) => p.n));
    const x = (i) => pad.l + (points.length < 2 ? 0 : (i * (width - pad.l - pad.r)) / (points.length - 1));
    const y = (n) => pad.t + (1 - n / max) * (height - pad.t - pad.b);
    const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.n).toFixed(1)}`).join(' ');
    const area = points.length ? `${path} L${x(points.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z` : '';
    const lab = (i) => svg('text', { x: x(i), y: height - 6, 'text-anchor': i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle', 'font-size': 11, fill: 'currentColor', opacity: 0.65 }, document.createTextNode(points[i].d.slice(5)));
    const mid = Math.floor((points.length - 1) / 2);
    return svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': 'Submissions per day', class: 'sjf-chart', width: '100%' },
        svg('line', { x1: pad.l, y1: y(0), x2: width - pad.r, y2: y(0), stroke: 'currentColor', 'stroke-opacity': 0.2 }),
        svg('line', { x1: pad.l, y1: y(max), x2: width - pad.r, y2: y(max), stroke: 'currentColor', 'stroke-opacity': 0.12, 'stroke-dasharray': '3 3' }),
        svg('text', { x: pad.l - 6, y: y(0) + 4, 'text-anchor': 'end', 'font-size': 11, fill: 'currentColor', opacity: 0.65 }, document.createTextNode('0')),
        svg('text', { x: pad.l - 6, y: y(max) + 4, 'text-anchor': 'end', 'font-size': 11, fill: 'currentColor', opacity: 0.65 }, document.createTextNode(String(max))),
        area ? svg('path', { d: area, fill: 'var(--sjc-accent,#2563eb)', 'fill-opacity': 0.12 }) : null,
        svg('path', { d: path, fill: 'none', stroke: 'var(--sjc-accent,#2563eb)', 'stroke-width': 2, 'stroke-linejoin': 'round' }),
        ...points.map((p, i) => svg('circle', { cx: x(i), cy: y(p.n), r: points.length > 45 ? 0 : 2.5, fill: 'var(--sjc-accent,#2563eb)' }, svg('title', {}, document.createTextNode(`${p.d}: ${p.n}`)))),
        points.length ? [lab(0), lab(mid), lab(points.length - 1)] : []);
}

/** Horizontal bars: [{name, n}] with a share of the largest (or of `total`). */
export function bars(items, total) {
    const top = Math.max(1, ...items.map((i) => i.n));
    return h('div', { class: 'sjf-bars' }, items.map((i) => h('div', { class: 'sjf-bar-row' },
        h('div', { class: 'sjf-bar-label', dir: 'auto', title: i.name, text: i.name }),
        h('div', { class: 'sjf-bar-track' }, h('div', { class: 'sjf-bar-fill', style: { width: Math.max(2, Math.round((i.n / top) * 100)) + '%' } })),
        h('div', { class: 'sjf-bar-n', text: total ? `${i.n} · ${Math.round((i.n / total) * 100)}%` : String(i.n) }))));
}

const card = (label, n, sub) => h('div', { class: 'sjf-card' }, h('div', { class: 'sjf-card-n', text: String(n) }), h('div', { class: 'sjf-card-l', text: label }), sub ? h('div', { class: 'small text-muted', text: sub }) : null);

export async function statsView(root, ctx) {
    const { api } = ctx;
    if (!ctx.info.forms.length) { root.replaceChildren(emptyState(ctx)); return; }
    let days = 30;
    const body = h('div');
    const range = h('select', { class: 'form-select form-select-sm', style: { width: 'auto' }, 'aria-label': 'Period', onchange: (e) => { days = Number(e.target.value); load(); } },
        [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days']].map(([v, l]) => h('option', { value: v, selected: v === days, text: l })));
    root.replaceChildren(h('div', { class: 'd-flex flex-wrap gap-2 align-items-center mb-3' }, formPicker(ctx, load), range), body);

    let loadSeq = 0;
    async function load() {
        const mine = ++loadSeq;
        body.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
        const s = (await api({ action: 'stats', form: ctx.formId, days })).stats;
        if (mine !== loadSeq) return;
        const avgDay = s.byDay.length ? Math.round((s.byDay.reduce((a, d) => a + d.n, 0) / s.byDay.length) * 10) / 10 : 0;
        body.replaceChildren(
            h('div', { class: 'sjf-cards' }, card('Today', s.today), card('Last 7 days', s.last7), card('Last 30 days', s.last30), card('All time', s.valid, s.spam ? `${s.spam} filed as spam` : ''), card('Per day', avgDay, `over ${s.byDay.length} days`)),
            h('div', { class: 'card card-body mb-3' }, h('h6', { text: 'Submissions per day' }), s.valid ? lineChart(s.byDay) : h('p', { class: 'text-muted small mb-0', text: 'No submissions yet.' })),
            h('div', { class: 'row g-3 mb-3' },
                h('div', { class: 'col-md-4' }, h('div', { class: 'card card-body h-100' }, h('h6', { text: 'By status' }), bars(Object.entries(s.byStatus).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n), s.total))),
                h('div', { class: 'col-md-4' }, h('div', { class: 'card card-body h-100' }, h('h6', { text: 'By language' }), s.byLang.length ? bars(s.byLang, s.valid) : h('p', { class: 'text-muted small mb-0', text: '—' }))),
                h('div', { class: 'col-md-4' }, h('div', { class: 'card card-body h-100' }, h('h6', { text: 'By page' }), s.byPage.length ? bars(s.byPage, s.valid) : h('p', { class: 'text-muted small mb-0', text: '—' })))),
            h('h6', { text: 'Answers, question by question' }),
            h('div', { class: 'row g-3' }, s.fields.map((f) => h('div', { class: 'col-md-6' }, h('div', { class: 'card card-body h-100' },
                h('div', { class: 'fw-semibold', dir: 'auto', text: f.label }),
                h('div', { class: 'small text-muted mb-2', text: `${f.answered} answered` + (s.valid ? ` of ${s.valid}` : '') }),
                f.counts && f.counts.length ? bars(f.counts, f.answered) : null,
                f.avg != null ? h('div', { class: 'small mt-2', text: `Average ${f.avg} (lowest ${f.min}, highest ${f.max})` }) : null,
                !f.counts && f.avg == null ? h('div', { class: 'small text-muted', text: 'Free-text answers are read in the Submissions tab.' }) : null)))));
    }
    await load();
}
