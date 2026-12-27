/** dom.js — tiny DOM helpers. Text is always set with textContent (no HTML injection from subscriber data). */
export function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k === 'text') el.textContent = v;
        else if (k === 'value') el.value = v;
        else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
}

export function toast(msg, kind = 'dark') {
    let box = document.getElementById('sjn-toasts');
    if (!box) { box = h('div', { id: 'sjn-toasts', class: 'toast-container position-fixed bottom-0 end-0 p-3', style: { zIndex: 2200 } }); document.body.append(box); }
    const el = h('div', { class: `toast align-items-center text-bg-${kind} border-0 show`, role: 'status' }, h('div', { class: 'd-flex' }, h('div', { class: 'toast-body', text: msg })));
    box.append(el);
    setTimeout(() => el.remove(), 4000);
}

/** Dialog without Bootstrap JS. Buttons: {label, kind, onClick(close) → false keeps it open}. */
export function dialog(title, bodyEl, buttons = [], { wide = false } = {}) {
    const overlay = h('div', { class: 'sjn-ov' });
    const close = () => overlay.remove();
    const box = h('div', { class: 'sjn-dlg card shadow' + (wide ? ' sjn-dlg-wide' : '') },
        h('div', { class: 'card-header d-flex justify-content-between align-items-center' }, h('strong', { text: title }),
            h('button', { type: 'button', class: 'btn-close', 'aria-label': 'Close', onclick: close })),
        h('div', { class: 'card-body' }, bodyEl),
        buttons.length ? h('div', { class: 'card-footer d-flex flex-wrap gap-2 justify-content-end' }, buttons.map((b) =>
            h('button', { type: 'button', class: 'btn btn-' + (b.kind || 'secondary'), text: b.label, onclick: async (e) => {
                e.target.disabled = true;
                try { const keep = await b.onClick?.(close); if (keep !== false) close(); } finally { e.target.disabled = false; }
            } }))) : null);
    overlay.append(box);
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
    document.body.append(overlay);
    return { close };
}

export function csvCell(v) {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;          // spreadsheet formula injection: subscriber data is untrusted input
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function download(name, text, type = 'text/plain') {
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.append(a); a.click(); a.remove();
}

export function fmtDate(iso) {
    if (!iso) return '';
    try { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); } catch (_) { return iso; }
}

/** Parses pasted/uploaded "email[,name[,lang]]" lines (a header row with "email" is skipped). */
export function parseList(text) {
    const out = [];
    String(text || '').split(/\r?\n/).forEach((line) => {
        const parts = line.split(/[,;\t]/).map((p) => p.trim().replace(/^"|"$/g, ''));
        if (!parts[0] || /^email$/i.test(parts[0])) return;
        out.push({ email: parts[0], name: parts[1] || '', lang: parts[2] || '' });
    });
    return out;
}
