/**
 * js/confirm_dialog.js
 * In-page replacements for the browser's alert(), confirm() and prompt(). Browsers can block those boxes, answer "no" without showing anything,
 * or hide them behind "prevent this page from creating more dialogs", which leaves a delete button that seems dead. These are a native <dialog>
 * element on the page itself: nothing a pop-up blocker can touch, keyboard friendly (Enter confirms, Esc cancels), right-to-left aware, and
 * styled with Bootstrap's button classes when the page has Bootstrap (and still readable without it).
 *
 * No imports: this file is copied as dialog.js into the plugin folders that must work on their own (contact, booking, newsletter, education).
 *
 *   if (!(await askConfirm('Delete this page?', { confirmText: 'Delete' }))) return;
 *   await askAlert('Select or create a menu first.');
 *   const name = await askPrompt('Name of the list', { value: 'Articles' });      // null when cancelled
 */
const WORDS = {
    title: ['Please confirm', 'يرجى التأكيد'], notice: ['Notice', 'تنبيه'], cancel: ['Cancel', 'إلغاء'], ok: ['OK', 'موافق'],
};
const word = (key) => WORDS[key][/^ar\b/i.test(document.documentElement.lang || '') ? 1 : 0];

const STYLE_ID = 'sj-dialog-style';
const CSS = `
dialog.sj-dialog{border:0;border-radius:14px;padding:0;max-width:min(30rem,calc(100vw - 2rem));width:100%;color:#1e293b;background:#fff;box-shadow:0 20px 60px rgba(15,23,42,.35)}
dialog.sj-dialog::backdrop{background:rgba(15,23,42,.55)}
dialog.sj-dialog form{margin:0;padding:1.5rem}
dialog.sj-dialog h2{font-size:1.15rem;font-weight:700;margin:0 0 .6rem;display:flex;align-items:center;gap:.5rem}
dialog.sj-dialog p{margin:0;white-space:pre-line;line-height:1.5}
dialog.sj-dialog input{display:block;width:100%;margin-top:.9rem;padding:.5rem .7rem;border:1px solid #cbd5e1;border-radius:8px;font:inherit;color:inherit;background:inherit}
dialog.sj-dialog .sj-dialog-actions{display:flex;justify-content:flex-end;gap:.5rem;margin-top:1.25rem}
dialog.sj-dialog .sj-dialog-actions button:not(.btn){padding:.45rem .95rem;border-radius:8px;border:1px solid #cbd5e1;background:#fff;font:inherit;cursor:pointer}
dialog.sj-dialog .sj-dialog-actions button.sj-danger:not(.btn){background:#dc3545;border-color:#dc3545;color:#fff}
dialog.sj-dialog .sj-dialog-actions button.sj-primary:not(.btn){background:#4f46e5;border-color:#4f46e5;color:#fff}
@media (prefers-color-scheme:dark){dialog.sj-dialog{color:#e2e8f0;background:#1e293b}dialog.sj-dialog input{border-color:#475569}dialog.sj-dialog .sj-dialog-actions button:not(.btn){background:#334155;border-color:#475569;color:#e2e8f0}}
`;

function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style'); st.id = STYLE_ID; st.textContent = CSS; document.head.append(st);
}

/** A browser without <dialog>.showModal() (a very old one, or a test environment) cannot show the dialog: the native boxes are the last resort. */
const canDialog = () => typeof document !== 'undefined' && typeof HTMLDialogElement !== 'undefined' && typeof HTMLDialogElement.prototype.showModal === 'function';

const native = () => (typeof window !== 'undefined' ? window : globalThis);

/** Opens a dialog and resolves with what `answer` holds when it closes. */
function openDialog({ title, message, icon, input, actions }) {
    if (!canDialog()) return Promise.resolve({ index: -1, value: null });
    ensureStyle();
    return new Promise((resolve) => {
        const dlg = document.createElement('dialog');
        dlg.className = 'sj-dialog modal-content';
        dlg.setAttribute('role', 'alertdialog');
        const form = document.createElement('form'); form.method = 'dialog';
        const h = document.createElement('h2');
        const i = document.createElement('i'); i.className = `bi ${icon}`; i.setAttribute('aria-hidden', 'true');
        h.append(i, document.createTextNode(title));
        const p = document.createElement('p'); p.textContent = message;
        const uid = `sjd${Math.random().toString(36).slice(2, 8)}`; h.id = `${uid}-t`; p.id = `${uid}-m`;          // the dialog is named by its title and described by its message
        dlg.setAttribute('aria-labelledby', h.id); dlg.setAttribute('aria-describedby', p.id);
        form.append(h, p);
        let field = null;
        if (input) { field = document.createElement('input'); field.type = 'text'; field.value = input.value || ''; field.placeholder = input.placeholder || ''; field.setAttribute('aria-label', message); form.append(field); }
        const bar = document.createElement('div'); bar.className = 'sj-dialog-actions';
        let chosen = -1;
        actions.forEach((a, n) => {
            const b = document.createElement('button'); b.type = a.default ? 'submit' : 'button'; b.textContent = a.label;
            b.className = `btn ${a.btn} ${a.cls || ''}`.trim();
            b.addEventListener('click', () => { chosen = n; dlg.close(); });
            bar.append(b);
        });
        form.append(bar); dlg.append(form); document.body.append(dlg);
        form.addEventListener('submit', (e) => { e.preventDefault(); chosen = actions.findIndex((a) => a.default); dlg.close(); });
        dlg.addEventListener('close', () => { const value = field ? field.value : null; dlg.remove(); resolve({ index: chosen, value }); });
        dlg.showModal();
        (field || bar.querySelector(actions.some((a) => a.focus) ? `button:nth-child(${actions.findIndex((a) => a.focus) + 1})` : 'button'))?.focus();
        if (field) field.select();
    });
}

/** true when confirmed; false when cancelled, closed or Esc. */
export async function askConfirm(message, { title = '', confirmText = '', cancelText = '', danger = true } = {}) {
    if (!canDialog()) return typeof native().confirm === 'function' ? native().confirm(message) : false;
    const r = await openDialog({
        title: title || word('title'), message, icon: danger ? 'bi-exclamation-triangle-fill text-danger' : 'bi-question-circle-fill text-primary',
        actions: [{ label: cancelText || word('cancel'), btn: 'btn-outline-secondary', focus: danger }, { label: confirmText || word('ok'), btn: danger ? 'btn-danger' : 'btn-primary', cls: danger ? 'sj-danger' : 'sj-primary', default: true, focus: !danger }],
    });
    return r.index === 1;
}

/** A message the visitor must acknowledge. */
export async function askAlert(message, { title = '', okText = '' } = {}) {
    if (!canDialog()) { if (typeof native().alert === 'function') native().alert(message); return; }
    await openDialog({ title: title || word('notice'), message, icon: 'bi-info-circle-fill text-primary', actions: [{ label: okText || word('ok'), btn: 'btn-primary', cls: 'sj-primary', default: true, focus: true }] });
}

/** The text typed, or null when cancelled. */
export async function askPrompt(message, { title = '', value = '', placeholder = '', okText = '', cancelText = '' } = {}) {
    if (!canDialog()) return typeof native().prompt === 'function' ? native().prompt(message, value) : null;
    const r = await openDialog({
        title: title || word('title'), message, icon: 'bi-pencil-square text-primary', input: { value, placeholder },
        actions: [{ label: cancelText || word('cancel'), btn: 'btn-outline-secondary' }, { label: okText || word('ok'), btn: 'btn-primary', cls: 'sj-primary', default: true }],
    });
    return r.index === 1 ? r.value : null;
}
