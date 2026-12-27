/**
 * app.js — the Helpdesk window: sign-in → tabs (Tickets, Customers, Settings). Mounted into the admin window inside the builder and into the Helpdesk card of
 * the stand-alone /admin/ page (plugins/admin/shell.js hands over `boot.auth` and `boot.siblings`, the other installed plugins).
 * It keeps the hub in step with the channels: a round when it opens, then every 30 seconds while the window is visible.
 */
import { h, toast } from './dom.js';
import { createApi, AuthError } from './api.js';
import { signIn, emailFromToken } from './auth.js';
import { channelClients, syncAll, linkChannels } from './channels.js';
import { ticketsView } from './tickets.js';
import { customersView } from './customers.js';
import { settingsView } from './settings.js';

const TABS = [
    { id: 'tickets', label: 'Tickets', icon: 'inbox', view: ticketsView },
    { id: 'customers', label: 'Customers', icon: 'people', view: customersView },
    { id: 'settings', label: 'Settings', icon: 'gear', view: settingsView },
];
const POLL_MS = 30000;

export function mountAdmin(root, boot) {
    let token = '';
    let disposed = false;
    let timer = null;
    const getToken = () => (boot.auth && boot.auth.getToken ? boot.auth.getToken() : token);
    const api = createApi(boot.webAppUrl, getToken, 'helpdesk');

    function loginScreen(msg) {
        const holder = h('div', { class: 'd-flex justify-content-center my-3' });
        root.replaceChildren(h('div', { class: 'card card-body shadow-sm mx-auto text-center', style: { maxWidth: '420px' } },
            h('h5', { text: 'Helpdesk' }),
            h('p', { class: 'text-muted small', text: 'Sign in with the Google account that owns the helpdesk script (or one the owner added as an agent).' }),
            msg ? h('div', { class: 'alert alert-warning small', text: msg }) : null, holder));
        (boot.auth ? boot.auth.signIn(holder) : signIn(holder, boot)).then((t) => { if (disposed) return; token = t; start(); })
            .catch((e) => { holder.replaceChildren(h('div', { class: 'text-danger small', text: e.message })); });
    }

    async function start() {
        root.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
        try {
            const info = await api({ action: 'info' });
            if (disposed) return;
            shell(info);
        } catch (e) {
            if (e.name === 'AuthError') { token = ''; loginScreen('That account is not allowed to open this helpdesk, or the sign-in expired. Try again.'); return; }
            root.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }), h('button', { class: 'btn btn-outline-secondary', text: 'Try again', onclick: start }));
        }
    }

    function shell(info) {
        const content = h('div', { class: 'sjh-pane' });
        const nav = h('nav', { class: 'sjc-folders', 'aria-label': 'Helpdesk' });
        const ctx = { api, info, boot, getToken, channels: channelClients(boot, getToken), listeners: new Set(), full: true };
        if (info.owner && info.pushSecret) linkChannels({ channels: ctx.channels, hubUrl: boot.webAppUrl, secret: info.pushSecret });          // in the background: new conversations are then pushed to this hub
        ctx.email = info.email || emailFromToken(token);
        ctx.agents = info.agents || [];
        let current = TABS[0];
        const show = async (tab) => {
            current = tab;
            ctx.listeners.clear();
            [...nav.querySelectorAll('.sjc-folder')].forEach((b) => b.classList.toggle('active', b.dataset.tab === tab.id));
            content.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
            try { await tab.view(content, ctx); } catch (e) {
                if (e instanceof AuthError || e.name === 'AuthError') { token = ''; stop(); loginScreen('Your sign-in expired. Please sign in again.'); return; }
                content.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }));
            }
        };
        ctx.go = (id) => show(TABS.find((t) => t.id === id) || TABS[0]);
        ctx.reload = () => show(current);
        ctx.sync = async (quiet) => {
            try {
                const r = await syncAll(ctx);
                if (disposed) return null;          // the panel was left while this was on its way
                ctx.full = false; ctx.counts = r.counts; ctx.present = r.present; ctx.failed = r.failed;
                if (!quiet && r.failed.length) toast(`${r.failed.map((f) => f.name).join(', ')} did not answer`, 'warning');
                ctx.listeners.forEach((fn) => fn(r));
                return r;
            } catch (e) { if (disposed) return null; if (e.name === 'AuthError') { token = ''; stop(); loginScreen('Your sign-in expired. Please sign in again.'); return null; } if (!quiet) toast(e.message, 'danger'); return null; }
        };
        nav.append(h('div', { class: 'sjc-folders-head', text: 'Helpdesk' }),
            ...TABS.map((t) => h('button', { type: 'button', class: 'sjc-folder', 'data-tab': t.id, onclick: () => show(t) }, h('i', { class: `bi bi-${t.icon}` }), h('span', { class: 'sjc-folder-name', text: t.label }))),
            h('div', { class: 'sjc-folders-spacer' }),
            h('div', { class: 'sjc-folders-foot small text-muted', text: ctx.email }));
        root.replaceChildren(h('div', { class: 'sjh-shell' }, nav, content));
        show(TABS[0]);
        ctx.sync(true);                                                              // the list repaints itself when this round is in
        timer = setInterval(() => { if (!disposed && (typeof document === 'undefined' || document.visibilityState !== 'hidden')) ctx.sync(true); }, POLL_MS);
    }

    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    loginScreen();
    return () => { disposed = true; stop(); };
}
