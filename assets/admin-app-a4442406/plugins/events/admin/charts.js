/** charts.js — a line chart and horizontal bars in inline SVG / divs (no chart library). */
import { h } from './dom.js';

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
    return svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': 'Submissions per day', class: 'sje-chart', width: '100%' },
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
    return h('div', { class: 'sje-bars' }, items.map((i) => h('div', { class: 'sje-bar-row' },
        h('div', { class: 'sje-bar-label', dir: 'auto', title: i.name, text: i.name }),
        h('div', { class: 'sje-bar-track' }, h('div', { class: 'sje-bar-fill', style: { width: Math.max(2, Math.round((i.n / top) * 100)) + '%' } })),
        h('div', { class: 'sje-bar-n', text: total ? `${i.n} · ${Math.round((i.n / total) * 100)}%` : String(i.n) }))));
}

