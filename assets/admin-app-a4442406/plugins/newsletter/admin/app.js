/**
 * app.js — the Newsletter manager: sign-in → folders (Campaigns, Subscribers, Settings). Mounted into a modal inside the builder dashboard (mount.js)
 * and into the Newsletter card of the stand-alone /admin/ page (plugins/admin/shell.js, which hands over `boot.auth`).
 */
import { h } from './dom.js';
import { createApi, AuthError } from './api.js';
import { signIn, emailFromToken } from './auth.js';
import { campaignsView } from './campaigns.js';
import { subscribersView } from './subscribers.js';
import { settingsView } from './settings.js';
import { syncTurnstileSecret } from '../../shared/turnstile-sync.js';

const ALL_TABS = [
    { id: 'campaigns', label: 'Campaigns', icon: 'send', view: campaignsView },
    { id: 'subscribers', label: 'Subscribers', icon: 'people', view: subscribersView },
    { id: 'settings', label: 'Settings', icon: 'gear', view: settingsView },
];

/** @param {{webAppUrl:string, googleClientId?:string, devToken?:string, turnstileSiteKey?:string, onSaveSiteKey?:Function}} boot */
export function mountAdmin(root, boot) {
    let token = '';
    let disposed = false;
    const api = createApi(boot.webAppUrl, () => (boot.auth && boot.auth.getToken ? boot.auth.getToken() : token));

    function loginScreen(msg) {
        const holder = h('div', { class: 'd-flex justify-content-center my-3' });
        root.replaceChildren(h('div', { class: 'card card-body shadow-sm mx-auto text-center', style: { maxWidth: '420px' } },
            h('h5', { text: 'Newsletter' }),
            h('p', { class: 'text-muted small', text: 'Sign in with the Google account that owns the newsletter script (or one you added as a helper).' }),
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
            shell(info);
        } catch (e) {
            if (e.name === 'AuthError') { token = ''; loginScreen('That account is not allowed to open this newsletter, or the sign-in expired. Try again.'); return; }
            root.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }), h('button', { class: 'btn btn-outline-secondary', text: 'Try again', onclick: start }));
        }
    }

    function shell(info) {
        // The Settings tab is the owner's (site-wide settings): staff see the work (messages, submissions, bookings …), not the setup. The script refuses their saves as well.
        const TABS = ALL_TABS.filter((t) => t.id !== 'settings' || info.owner);
        const content = h('div', { class: 'sjn-pane' });
        const nav = h('nav', { class: 'sjc-folders', 'aria-label': 'Newsletter' });
        const ctx = { api, info, boot };
        // The emails link to pages on the owner's website; the script needs to know its address (the builder knows it).
        if (boot.siteUrl && info.settings && info.settings.siteUrl !== boot.siteUrl) {
            api({ action: 'saveSettings', settings: { siteUrl: boot.siteUrl } }).then((r) => { Object.assign(info.settings, r.settings); }).catch(() => { /* shown in Settings */ });
        }
        const show = async (tab) => {
            [...nav.querySelectorAll('.sjc-folder')].forEach((b) => b.classList.toggle('active', b.dataset.tab === tab.id));
            content.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
            try { await tab.view(content, ctx); } catch (e) {
                if (e instanceof AuthError || e.name === 'AuthError') { token = ''; loginScreen('Your sign-in expired. Please sign in again.'); return; }
                content.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }));
            }
        };
        nav.append(h('div', { class: 'sjc-folders-head', text: 'Newsletter' }),
            ...TABS.map((t) => h('button', { type: 'button', class: 'sjc-folder', 'data-tab': t.id, onclick: () => show(t) }, h('i', { class: `bi bi-${t.icon}` }), h('span', { class: 'sjc-folder-name', text: t.label }))),
            h('div', { class: 'sjc-folders-spacer' }),
            h('div', { class: 'sjc-folders-foot small text-muted', text: info.email || emailFromToken(token) }));
        root.replaceChildren(h('div', { class: 'sjn-shell' }, nav, content));
        show(TABS[0]);
    }

    loginScreen();
    return () => { disposed = true; };
}
