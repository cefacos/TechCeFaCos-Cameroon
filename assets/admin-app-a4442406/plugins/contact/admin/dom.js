/** dom.js — tiny DOM helpers. Text is always set with textContent (no HTML injection from visitor messages). */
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
    let box = document.getElementById('sjc-toasts');
    if (!box) { box = h('div', { id: 'sjc-toasts', class: 'toast-container position-fixed bottom-0 end-0 p-3', style: { zIndex: 2200 } }); document.body.append(box); }
    const el = h('div', { class: `toast align-items-center text-bg-${kind} border-0 show`, role: 'status' }, h('div', { class: 'd-flex' }, h('div', { class: 'toast-body', text: msg })));
    box.append(el);
    setTimeout(() => el.remove(), 3500);
}

export function csvCell(v) {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;          // spreadsheet formula injection: submissions are untrusted input
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function download(name, text, type = 'text/plain') {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = h('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);          // the browser has started the save by then
}

export function fmtDate(iso) {
    try { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); } catch (_) { return iso; }
}
