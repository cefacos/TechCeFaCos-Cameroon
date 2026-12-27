/**
 * app.js — the Push admin: send a notification and see the statistics. Mounted into the Push card of the stand-alone /admin/ page (plugins/admin/shell.js);
 * same host contract as the other plugins (`boot.auth` brings the page's sign-in). The Push helper script does the sending: this page only asks it.
 */
import { h } from '../../contact/admin/dom.js';
import { createApi, AuthError } from '../../contact/admin/api.js';

const REASONS = { 404: 'subscription expired', 410: 'subscription expired', 401: 'not allowed', 403: 'not allowed', network: 'network error', 'no-key': 'no sending key', 'no-address': 'no address' };
export const reasonText = (r) => Object.entries(r || {}).map(([k, v]) => `${v} × ${REASONS[k] || 'error ' + k}`).join(', ');
const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '–');

/** The numbers over a list of sends (newest first): totals and delivery rate. */
export function totalsOf(history, subscribers) {
    const sent = history.reduce((n, x) => n + (x.sent || 0), 0), failed = history.reduce((n, x) => n + (x.failed || 0), 0);
    return { notifications: history.length, subscribers: subscribers ?? (history[0] ? history[0].total : 0), delivered: sent, rate: pct(sent, sent + failed) };
}

export function mountAdmin(root, boot) {
    let disposed = false;
    const api = createApi(boot.webAppUrl, () => boot.auth.getToken(), 'push');

    function loginScreen(msg) {
        const holder = h('div', { class: 'd-flex justify-content-center my-3' });
        root.replaceChildren(h('div', { class: 'card card-body shadow-sm mx-auto text-center', style: { maxWidth: '420px' } },
            h('h5', { text: 'Push notifications' }),
            h('p', { class: 'text-muted small', text: 'Sign in with the Google account that owns your site’s plugins.' }),
            msg ? h('div', { class: 'alert alert-warning small', text: msg }) : null, holder));
        boot.auth.signIn(holder).then(() => { if (!disposed) start(); }).catch((e) => holder.replaceChildren(h('div', { class: 'text-danger small', text: e.message })));
    }

    async function start(banner = null) {
        if (disposed) return;          // a send that finishes after the panel was left must not draw over the next panel
        root.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
        try { const info = await api({ action: 'info' }); if (!disposed) view(info, banner); }
        catch (e) {
            if (e instanceof AuthError || e.name === 'AuthError') { loginScreen('That account is not allowed to open the push notifications, or the sign-in expired. Try again.'); return; }
            root.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }), h('button', { class: 'btn btn-outline-secondary', text: 'Try again', onclick: () => start() }));
        }
    }

    function stat(value, label) { return h('div', { class: 'flex-fill text-center p-2 border rounded bg-body' }, h('div', { class: 'fs-4 fw-semibold', text: String(value) }), h('div', { class: 'text-muted small', text: label })); }

    /** The Settings tab: where visitors are offered the subscribe button. Only the builder holds the site's settings, so the stand-alone /admin/ page says where to find them. */
    function settingsView() {
        if (!boot.places) {
            return h('div', { class: 'card card-body shadow-sm' }, h('h6', { text: 'Where visitors can subscribe' }),
                h('p', { class: 'text-muted small mb-0', text: 'These are part of your website, so they are changed in the builder: open this window from the Plugins page there (Push notifications → Open admin → Settings), then publish.' }));
        }
        const chosen = new Set(boot.places.current);
        const status = h('div', { class: 'small mt-2' });
        const boxes = boot.places.options.map(([id, label]) => h('div', { class: 'form-check' },
            h('input', { class: 'form-check-input', type: 'checkbox', id: 'sjp-place-' + id, checked: chosen.has(id), onchange: (e) => { if (e.target.checked) chosen.add(id); else chosen.delete(id); } }),
            h('label', { class: 'form-check-label', for: 'sjp-place-' + id, text: label })));
        return h('div', { class: 'card card-body shadow-sm' }, h('h6', { class: 'mb-3', text: 'Where visitors can subscribe' }), ...boxes,
            h('p', { class: 'form-text mt-2', text: 'Choose as many as you like. You can also make any link or button subscribe: set its address to #subscribe.' }),
            h('div', {}, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => {
                boot.places.save(boot.places.options.map(([id]) => id).filter((id) => chosen.has(id)));
                status.className = 'small mt-2 text-success'; status.textContent = 'Saved. Publish your site to put it on your pages.';
            } }, 'Save settings')), status);
    }

    function view(info, banner, tab = 'send') {
        const history = info.history || [], t = totalsOf(history, info.subscribers);
        if (info.countFailed) t.subscribers = '?';          // the count could not be read: not the same as nobody subscribed
        else if (info.subscribersMore) t.subscribers = `${t.subscribers}+`;
        const title = h('input', { class: 'form-control', maxlength: '100', placeholder: 'New article published', 'aria-label': 'Title' });
        const body = h('textarea', { class: 'form-control', rows: '2', maxlength: '300', placeholder: 'Check out the latest post… (optional)', 'aria-label': 'Message' });
        const url = h('input', { class: 'form-control', type: 'text', placeholder: '/ or https://… (optional)', 'aria-label': 'Link' });
        const status = h('div', { class: 'small mt-2' });
        const send = h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
            if (!title.value.trim()) { title.focus(); return; }
            send.disabled = true; status.className = 'small mt-2 text-muted'; status.textContent = 'Sending…';
            try {
                const r = await api({ action: 'send', title: title.value, body: body.value, url: url.value });
                start({ ok: (r.sent > 0 || r.total === 0) && !r.partial, text: (r.partial ? 'Only part of the audience was covered (the list is larger than one send can reach): send again later for the rest. ' : '') + (r.total ? `Sent to ${r.sent} of ${r.total} subscriber${r.total !== 1 ? 's' : ''}.${r.failed ? ' ' + reasonText(r.reasons) : ''}${r.sent ? ' Nothing on your own screen? Check your computer’s notification settings for your browser, and that Do Not Disturb or Focus is off.' : ''}` : 'Nobody is subscribed yet: publish the site, open it and press Allow when it asks about notifications.') });
            } catch (e) {
                if (e instanceof AuthError || e.name === 'AuthError') { loginScreen('Your sign-in expired. Please sign in again.'); return; }
                send.disabled = false; status.className = 'small mt-2 text-danger'; status.textContent = e.message;
            }
        } }, h('i', { class: 'bi bi-send me-1' }), 'Send');
        const rows = history.map((x) => h('tr', {},
            h('td', { class: 'text-nowrap small', text: new Date(x.at).toLocaleString() }),
            h('td', {}, h('div', { class: 'fw-semibold small', text: x.title || '' }), x.body ? h('div', { class: 'text-muted small', text: x.body }) : null),
            h('td', { class: 'text-end small' }, `${x.sent || 0} / ${x.total || 0}`, x.failed ? h('div', { class: 'text-danger', style: { fontSize: '.72rem' }, text: reasonText(x.reasons) || x.failed + ' failed' }) : null)));
        const tabs = h('ul', { class: 'nav nav-tabs mb-3' }, ...[['send', 'Notifications'], ['settings', 'Settings']].map(([id, label]) => h('li', { class: 'nav-item' },
            h('button', { type: 'button', class: 'nav-link' + (tab === id ? ' active' : ''), onclick: () => view(info, null, id), text: label }))));
        if (tab === 'settings') { root.replaceChildren(h('div', { class: 'mx-auto', style: { maxWidth: '720px' } }, tabs, settingsView())); return; }
        root.replaceChildren(h('div', { class: 'mx-auto', style: { maxWidth: '720px' } }, tabs,
            banner ? h('div', { class: `alert alert-${banner.ok ? 'success' : 'warning'} small py-2`, text: banner.text }) : null,
            h('div', { class: 'd-flex gap-2 mb-3 flex-wrap' }, stat(t.notifications, 'Notifications sent'), stat(t.subscribers, 'Subscribers'), stat(t.delivered, 'Delivered'), stat(t.rate, 'Delivery rate')),
            h('div', { class: 'card card-body shadow-sm mb-3' }, h('h6', { class: 'mb-3', text: 'Send a notification' }),
                h('div', { class: 'mb-2' }, title), h('div', { class: 'mb-2' }, body), h('div', { class: 'mb-2' }, url), h('div', {}, send), status),
            h('div', { class: 'card card-body shadow-sm' }, h('h6', { class: 'mb-3', text: 'History' }),
                history.length ? h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'table table-sm align-middle mb-0' },
                    h('thead', {}, h('tr', {}, h('th', { text: 'When' }), h('th', { text: 'Notification' }), h('th', { class: 'text-end', text: 'Delivered' }))), h('tbody', {}, rows)))
                    : h('p', { class: 'text-muted small mb-0', text: 'Nothing sent yet.' }))));
    }

    loginScreen();
    return () => { disposed = true; };
}
