/**
 * app.js — the Events manager: sign-in → tabs (Events, Registrations, Statistics, Settings). Mounted into the admin window inside the builder and into the
 * Events card of the stand-alone /admin/ page (plugins/admin/shell.js hands over `boot.auth`).
 */
import { h } from './dom.js';
import { createApi, AuthError } from './api.js';
import { signIn, emailFromToken } from './auth.js';
import { eventsView } from './events.js';
import { registrationsView } from './registrations.js';
import { statsView } from './stats.js';
import { settingsView } from './settings.js';
import { syncTurnstileSecret } from '../../shared/turnstile-sync.js';

const ALL_TABS = [
    { id: 'events', label: 'Events', icon: 'calendar-event', view: eventsView },
    { id: 'registrations', label: 'Registrations', icon: 'people', view: registrationsView },
    { id: 'stats', label: 'Statistics', icon: 'bar-chart', view: statsView },
    { id: 'settings', label: 'Settings', icon: 'gear', view: settingsView },
];

export function mountAdmin(root, boot) {
    let token = '';
    let disposed = false;
    const api = createApi(boot.webAppUrl, () => (boot.auth && boot.auth.getToken ? boot.auth.getToken() : token), 'events');

    function loginScreen(msg) {
        const holder = h('div', { class: 'd-flex justify-content-center my-3' });
        root.replaceChildren(h('div', { class: 'card card-body shadow-sm mx-auto text-center', style: { maxWidth: '420px' } },
            h('h5', { text: 'Events' }),
            h('p', { class: 'text-muted small', text: 'Sign in with the Google account that owns the events script (or one you added as an admin).' }),
            msg ? h('div', { class: 'alert alert-warning small', text: msg }) : null, holder));
        (boot.auth ? boot.auth.signIn(holder) : signIn(holder, boot)).then((t) => { if (disposed) return; token = t; start(); })
            .catch((e) => { holder.replaceChildren(h('div', { class: 'text-danger small', text: e.message })); });
    }

    async function start() {
        root.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
        try {
            const info = await api({ action: 'info' });
            if (disposed) return;
            await syncTurnstileSecret({ api, info, boot });          // after a reinstall the script has no secret: send it again if the builder has the check on
            if (boot.siteUrl && info.settings && info.settings.siteUrl !== boot.siteUrl) {          // let the script know the site's address, so e-mail links open pages there
                api({ action: 'saveSettings', settings: { siteUrl: boot.siteUrl } }).then((r) => { Object.assign(info.settings, r.settings); }).catch(() => { /* shown in Settings */ });
            }
            shell(info);
        } catch (e) {
            if (e.name === 'AuthError') { token = ''; loginScreen('That account is not allowed to open these events, or the sign-in expired. Try again.'); return; }
            root.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }), h('button', { class: 'btn btn-outline-secondary', text: 'Try again', onclick: start }));
        }
    }

    function shell(info) {
        // The Settings tab is the owner's (site-wide settings): staff see the work (messages, submissions, bookings …), not the setup. The script refuses their saves as well.
        const TABS = ALL_TABS.filter((t) => t.id !== 'settings' || info.owner);
        const content = h('div', { class: 'sje-pane' });
        const nav = h('nav', { class: 'sjc-folders', 'aria-label': 'Events' });
        const ctx = { api, info, boot, eventId: '' };
        let current = TABS[0];
        const show = async (tab) => {
            current = tab;
            [...nav.querySelectorAll('.sjc-folder')].forEach((b) => b.classList.toggle('active', b.dataset.tab === tab.id));
            content.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
            try { await tab.view(content, ctx); } catch (e) {
                if (current !== tab) return;          // a tab left meanwhile: its late error must not replace the one on screen
                if (e instanceof AuthError || e.name === 'AuthError') { token = ''; loginScreen('Your sign-in expired. Please sign in again.'); return; }
                content.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }));
            }
        };
        ctx.go = (id, eventId) => { if (eventId) ctx.eventId = eventId; return show(TABS.find((t) => t.id === id) || TABS[0]); };
        ctx.reload = () => show(current);
        nav.append(h('div', { class: 'sjc-folders-head', text: 'Events' }),
            ...TABS.map((t) => h('button', { type: 'button', class: 'sjc-folder', 'data-tab': t.id, onclick: () => show(t) }, h('i', { class: `bi bi-${t.icon}` }), h('span', { class: 'sjc-folder-name', text: t.label }))),
            h('div', { class: 'sjc-folders-spacer' }),
            h('div', { class: 'sjc-folders-foot small text-muted', text: info.email || emailFromToken(token) }));
        root.replaceChildren(h('div', { class: 'sje-shell' }, nav, content));
        show(TABS[0]);
    }

    loginScreen();
    return () => { disposed = true; };
}
