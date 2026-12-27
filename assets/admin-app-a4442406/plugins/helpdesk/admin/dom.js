/** dom.js — tiny DOM helpers. Text is always set with textContent (no HTML injection from submission data). */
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
    let box = document.getElementById('sjh-toasts');
    if (!box) { box = h('div', { id: 'sjh-toasts', class: 'toast-container position-fixed bottom-0 end-0 p-3', style: { zIndex: 2200 } }); document.body.append(box); }
    const el = h('div', { class: `toast align-items-center text-bg-${kind} border-0 show`, role: 'status' }, h('div', { class: 'd-flex' }, h('div', { class: 'toast-body', text: msg })));
    box.append(el);
    setTimeout(() => el.remove(), 4000);
}

/** Dialog without Bootstrap JS. Buttons: {label, kind, onClick(close) → false keeps it open}. */
export function dialog(title, bodyEl, buttons = [], { wide = false } = {}) {
    const overlay = h('div', { class: 'sjh-ov' });
    const opener = document.activeElement, tid = 'sj-dlg-' + Math.random().toString(36).slice(2, 8);
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    const close = () => { document.removeEventListener('keydown', onKey, true); overlay.remove(); try { opener?.focus?.(); } catch (_) { /* the opener is gone */ } };          // focus goes back to what opened it
    const box = h('div', { class: 'sjh-dlg card shadow' + (wide ? ' sjh-dlg-wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': tid },
        h('div', { class: 'card-header d-flex justify-content-between align-items-center' }, h('strong', { id: tid, text: title }),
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
    document.addEventListener('keydown', onKey, true);
    (box.querySelector('input, textarea, select') || box.querySelector('.card-footer button:last-child') || box.querySelector('button'))?.focus();          // keyboard users start inside the dialog
    return { close };
}

export function csvCell(v) {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;          // spreadsheet formula injection: submission data is untrusted input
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
