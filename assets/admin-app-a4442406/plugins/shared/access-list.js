/**
 * access-list.js — the "Other Google accounts allowed …" setting as a list: each address on its own row with Edit and Delete buttons, and a box with a "+" to add one.
 * The plugins keep this setting as one text value ("a@x.com, b@y.com", split by their own save code), so the widget writes that same text back into `state[key]` after every change:
 * nothing else in a settings page has to change.
 *
 *   accessList(state, 'admins', { label, hint, readOnly, max = 10 })  → an element to put in the page
 */
const EMAIL = /^[^\s@,;<>"']+@[^\s@,;<>"']+\.[^\s@,;<>"']{2,}$/;

const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    }
    e.append(...kids.flat().filter((x) => x != null));
    return e;
};
const icon = (name) => el('i', { class: 'bi bi-' + name, 'aria-hidden': 'true' });

export const splitList = (str) => String(str || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);

export function accessList(state, key, { label = 'Other Google accounts', hint = '', readOnly = false, max = 10, placeholder = 'helper@example.com' } = {}) {
    const items = [...new Set(splitList(state[key]))];
    let editing = -1;
    const sync = () => { state[key] = items.join(', '); };
    const box = el('div', { class: 'sj-access mb-3' });
    const note = el('div', { class: 'small text-danger mt-1', role: 'alert' });
    const say = (msg) => { note.textContent = msg || ''; };

    /** Checks an address typed by the person; returns an error text or ''. `skip` = the row being edited. */
    const problem = (v, skip = -1) => {
        if (!EMAIL.test(v)) return 'That does not look like an email address.';
        if (items.some((x, i) => x === v && i !== skip)) return 'That address is already in the list.';
        if (skip < 0 && items.length >= max) return `You can add up to ${max} addresses.`;
        return '';
    };

    function paint() {
        const rows = items.map((addr, i) => {
            if (i === editing) {
                const inp = el('input', { class: 'form-control form-control-sm', type: 'email', value: addr, 'aria-label': 'Email address' });
                const save = () => { const v = inp.value.trim().toLowerCase(); const p = problem(v, i); if (p) { say(p); return; } items[i] = v; editing = -1; say(''); sync(); paint(); };
                inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } else if (e.key === 'Escape') { editing = -1; say(''); paint(); } });
                setTimeout(() => { try { inp.focus(); inp.select(); } catch (_) { /* detached */ } }, 0);
                return el('div', { class: 'input-group input-group-sm mb-1' }, inp,
                    el('button', { type: 'button', class: 'btn btn-primary', title: 'Save', 'aria-label': 'Save', onclick: save }, icon('check-lg')),
                    el('button', { type: 'button', class: 'btn btn-outline-secondary', title: 'Cancel', 'aria-label': 'Cancel', onclick: () => { editing = -1; say(''); paint(); } }, icon('x-lg')));
            }
            return el('div', { class: 'd-flex align-items-center gap-2 border rounded px-2 py-1 mb-1' },
                icon('person'), el('span', { class: 'flex-grow-1 text-break', text: addr }),
                readOnly ? null : el('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', title: 'Edit', 'aria-label': 'Edit ' + addr, onclick: () => { editing = i; say(''); paint(); } }, icon('pencil')),
                readOnly ? null : el('button', { type: 'button', class: 'btn btn-sm btn-outline-danger', title: 'Delete', 'aria-label': 'Delete ' + addr, onclick: () => { items.splice(i, 1); editing = -1; say(''); sync(); paint(); } }, icon('trash')));
        });
        const input = el('input', { class: 'form-control form-control-sm', type: 'email', placeholder, 'aria-label': 'Add an email address' });
        const add = () => { const v = input.value.trim().toLowerCase(); if (!v) return; const p = problem(v); if (p) { say(p); return; } items.push(v); say(''); sync(); paint(); };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
        box.replaceChildren(...[
            el('label', { class: 'form-label small', text: label }),
            ...(rows.length ? rows : [el('div', { class: 'small text-muted mb-1', text: 'Nobody yet: only you can open it.' })]),
            readOnly ? null : el('div', { class: 'input-group input-group-sm mt-2' }, input, el('button', { type: 'button', class: 'btn btn-outline-primary', title: 'Add', 'aria-label': 'Add', onclick: add }, icon('plus-lg'))),
            note, hint ? el('div', { class: 'form-text', text: hint }) : null].filter((x) => x != null));       // replaceChildren(null) would write the word "null"
    }
    paint();
    return box;
}
