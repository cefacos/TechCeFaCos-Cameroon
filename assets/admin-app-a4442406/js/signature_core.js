/**
 * js/signature_core.js
 * The handwritten-signature field: what is stored, how it is checked, and how the picture is made.
 *
 * ONE source for three places: the builder (shows a signature in the Contact inbox), the published page (the pad the visitor signs on) and the tests.
 * It is a factory function with no outside references, so the exporter can write its source straight into a page: `(${sigCore.toString()})()`.
 *
 * STORED FORM ("stroke data") — plain JSON, numbers and one colour word only, a few KB:
 *     {"v":1,"w":520,"h":220,"p":2.5,"c":"blue","s":[[x,y,x,y,…],[…]]}          w,h = the pad's size · p = pen width · c = black|blue|green · s = strokes
 *     {"v":1,"t":"Jane Smith"}                                                      a typed name (for people who cannot draw), optional "c"
 * The picture (SVG) is NEVER stored or sent: it is built from these numbers wherever it is shown, only ever from numbers and a colour taken from a fixed
 * list, and shown through <img>. Whatever arrives from a browser is checked again by `validate` (and, on the server, by the same rules in Apps Script).
 *
 * Decisions (owner, 2026-10-26): natural ink OFF (one even pen width), no timing captured, three colours only (no red), the data is thinned automatically to
 * stay under a size target, and none of that is shown to the signer as a setting.
 */
export function sigCore() {
    const COLORS = { black: '#111827', blue: '#1e40af', green: '#166534' };            // dark shades: readable on white and when printed
    const PENS = { thin: 1.5, medium: 2.5, thick: 4 };
    const LIMITS = { maxChars: 12000, targetChars: 6000, maxStrokes: 40, maxPoints: 2000, minDim: 50, maxDim: 2000 };
    const r1 = (n) => Math.round(n * 10) / 10;
    const num = (n, lo, hi) => typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi;

    /** Ramer–Douglas–Peucker: drops points that change the shape by less than `eps` pixels. `pts` = [[x,y], …] */
    function simplify(pts, eps) {
        if (pts.length < 3 || eps <= 0) return pts;
        const sq = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
        const dist = (p, a, b) => {
            const l = sq(a, b); if (!l) return Math.sqrt(sq(p, a));
            let t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l; t = Math.max(0, Math.min(1, t));
            return Math.sqrt(sq(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]));
        };
        const keep = new Array(pts.length).fill(false); keep[0] = keep[pts.length - 1] = true;
        const stack = [[0, pts.length - 1]];
        while (stack.length) {
            const [s, e] = stack.pop(); let max = 0, idx = -1;
            for (let i = s + 1; i < e; i++) { const d = dist(pts[i], pts[s], pts[e]); if (d > max) { max = d; idx = i; } }
            if (max > eps && idx > -1) { keep[idx] = true; stack.push([s, idx], [idx, e]); }
        }
        return pts.filter((_, i) => keep[i]);
    }

    /**
     * strokes = [[ [x,y], … ], …] in pad pixels. Returns { data, text, eps, whole, before, tooBig }: the stroke data thinned only as far as needed to stay
     * under `target` characters (tolerance up to 4 px, then whole-pixel coordinates); `tooBig` when even that does not fit `maxChars`.
     */
    function build(strokes, { w, h, pen = PENS.medium, color = 'black', target = LIMITS.targetChars }) {
        const make = (eps, whole) => {
            const rc = whole ? Math.round : r1;
            const s = strokes.filter((st) => st.length).slice(0, LIMITS.maxStrokes).map((st) => simplify(st.map((p) => [p[0], p[1]]), eps).flatMap((p) => [rc(p[0]), rc(p[1])]));
            const data = { v: 1, w: Math.round(w), h: Math.round(h), p: r1(pen), c: COLORS[color] ? color : 'black', s };
            return { data, text: JSON.stringify(data), eps, whole };
        };
        let cur = make(0.8, false); const before = cur.text.length;
        if (before > target) {
            let lo = 0.8, hi = 4, best = null;
            for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2, t = make(mid, false); if (t.text.length <= target) { best = t; hi = mid; } else lo = mid; }
            cur = best || make(4, true);
        }
        const dropped = strokes.filter((st) => st.length).length > LIMITS.maxStrokes;          // strokes cut off to fit count as "too big": the signer is told, not given a signature that silently misses part of the drawing
        return { ...cur, before, tooBig: dropped || cur.text.length > LIMITS.maxChars };
    }

    /** Typed names: letters (any language), spaces and . ' - only. */
    const NAME = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]{0,78}[\p{L}\p{M}.]$/u;

    /** What the SERVER does with whatever arrives: JSON only, known keys only, numbers only, in range, with limits. Returns { ok, error, clean, text }. */
    function validate(input) {
        const bad = (error) => ({ ok: false, error, clean: null, text: '' });
        let d = input;
        if (typeof input === 'string') {
            if (input.length > LIMITS.maxChars) return bad('too long');
            try { d = JSON.parse(input); } catch (_) { return bad('not JSON'); }
        }
        if (!d || typeof d !== 'object' || Array.isArray(d)) return bad('not an object');
        if (d.v !== 1) return bad('unknown version');
        if (d.c !== undefined && !COLORS[d.c]) return bad('colour not allowed');
        if (Object.prototype.hasOwnProperty.call(d, 't')) {
            if (Object.keys(d).some((k) => !['v', 't', 'c'].includes(k))) return bad('unknown key');
            if (typeof d.t !== 'string' || !NAME.test(d.t)) return bad('bad name');
            const clean = { v: 1, t: d.t, ...(d.c ? { c: d.c } : {}) };
            return { ok: true, error: '', clean, text: JSON.stringify(clean) };
        }
        if (Object.keys(d).some((k) => !['v', 'w', 'h', 'p', 'c', 's'].includes(k))) return bad('unknown key');
        if (!num(d.w, LIMITS.minDim, LIMITS.maxDim) || !num(d.h, LIMITS.minDim, LIMITS.maxDim)) return bad('bad size');
        if (!num(d.p, 0.5, 8) || !COLORS[d.c]) return bad('bad pen or colour');
        if (!Array.isArray(d.s) || d.s.length < 1 || d.s.length > LIMITS.maxStrokes) return bad('bad number of strokes');
        let total = 0; const s = [];
        for (const st of d.s) {
            if (!Array.isArray(st) || st.length < 2 || st.length % 2) return bad('a stroke is not a list of points');
            total += st.length / 2; if (total > LIMITS.maxPoints) return bad('too many points');
            const out = [];
            for (let i = 0; i < st.length; i += 2) { if (!num(st[i], 0, d.w) || !num(st[i + 1], 0, d.h)) return bad('a number is missing or out of range'); out.push(r1(st[i]), r1(st[i + 1])); }
            s.push(out);
        }
        const clean = { v: 1, w: Math.round(d.w), h: Math.round(d.h), p: r1(d.p), c: d.c, s };
        return { ok: true, error: '', clean, text: JSON.stringify(clean) };
    }

    /** Is this value (probably) a signature? A quick test for lists and exports; `validate` decides. */
    const looksLikeSignature = (v) => typeof v === 'string' && /^\{"v":1,"(?:w|t)":/.test(v);

    /** The picture: an SVG built only from numbers and one fixed colour. Pass CLEAN data (from `validate`). Returns '' for a typed name. */
    function svg(data) {
        if (!data || !data.s) return '';
        const f = (n) => String(r1(n));
        const paths = data.s.map((st) => {
            const pts = []; for (let i = 0; i < st.length; i += 2) pts.push([st[i], st[i + 1]]);
            if (pts.length === 1) return `M${f(pts[0][0])} ${f(pts[0][1])}l0.1 0`;
            let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
            if (pts.length < 3) { for (let i = 1; i < pts.length; i++) d += `L${f(pts[i][0])} ${f(pts[i][1])}`; return d; }
            for (let i = 1; i < pts.length - 1; i++) d += `Q${f(pts[i][0])} ${f(pts[i][1])} ${f((pts[i][0] + pts[i + 1][0]) / 2)} ${f((pts[i][1] + pts[i + 1][1]) / 2)}`;
            const last = pts[pts.length - 1]; return d + `L${f(last[0])} ${f(last[1])}`;
        });
        const xs = data.s.flatMap((st) => st.filter((_, i) => i % 2 === 0)), ys = data.s.flatMap((st) => st.filter((_, i) => i % 2 === 1)), pad = 8 + data.p;
        const x0 = Math.floor(Math.min(...xs) - pad), y0 = Math.floor(Math.min(...ys) - pad), w = Math.ceil(Math.max(...xs) + pad) - x0, h = Math.ceil(Math.max(...ys) + pad) - y0;
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Signature" fill="none" stroke="${COLORS[data.c]}" stroke-width="${f(data.p)}" stroke-linecap="round" stroke-linejoin="round">${paths.map((d) => `<path d="${d}"/>`).join('')}</svg>`;
    }

    /** data: URI for <img src>. */
    const dataUri = (svgText) => 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgText)));

    return { COLORS, PENS, LIMITS, simplify, build, validate, svg, dataUri, looksLikeSignature };
}

export const core = sigCore();
