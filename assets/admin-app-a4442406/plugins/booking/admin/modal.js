/** modal.js — a small dialog for the booking admin (no Bootstrap JavaScript). Buttons: {label, kind, onClick(close) → false keeps it open}. */
import { h } from '../../contact/admin/dom.js';

export function modal(title, body, buttons = []) {
    const overlay = h('div', { class: 'sjbk-ov' });
    const close = () => overlay.remove();
    const foot = h('div', { class: 'd-flex justify-content-end gap-2 mt-3' });
    buttons.forEach((b) => foot.append(h('button', { type: 'button', class: 'btn btn-' + (b.kind || 'light'), text: b.label, onclick: async (e) => {
        e.target.disabled = true;
        try { if ((await (b.onClick ? b.onClick(close) : undefined)) !== false) close(); } finally { e.target.disabled = false; }
    } })));
    overlay.append(h('div', { class: 'sjbk-dlg card shadow', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('div', { class: 'card-header fw-semibold', text: title }), h('div', { class: 'card-body' }, body, foot)));
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
    document.body.append(overlay);
    const first = overlay.querySelector('input,select,textarea,button');
    if (first) first.focus();
    return { close };
}

export const ERROR_TEXT = {
    taken: 'That time is already taken.', unavailable: 'That time is outside the working hours, time off or booking window.', busy: 'The booking system is busy, try again in a moment.',
    required: 'Name and phone number are needed.', 'bad-email': 'The e-mail address does not look right.', 'bad-request': 'Something in the form is not valid.',
    'not-found': 'That booking no longer exists.', cancelled: 'That booking is cancelled.', forbidden: 'Your role does not allow this.', rate: 'Too many requests, wait a minute.', limit: 'This customer already has too many open bookings.',
};
export const errorText = (code) => ERROR_TEXT[code] || 'The request failed' + (code ? ' (' + code + ')' : '') + '.';
