/**
 * app.js — the Contact inbox: sign-in → tabs (Inbox, Settings). Mounted into a modal inside the builder dashboard (mount.js)
 * and into the Contact tab of the stand-alone /admin/ page (plugins/admin/shell.js).
 */
import { h } from './dom.js';
import { createApi, AuthError } from './api.js';
import { signIn, emailFromToken } from './auth.js';
import { inboxView } from './inbox.js';
import { settingsView } from './settings.js';
import { syncTurnstileSecret } from '../../shared/turnstile-sync.js';

const ALL_TABS = [{ id: 'inbox', label: 'Inbox', icon: 'inbox', view: inboxView }, { id: 'settings', label: 'Settings', icon: 'gear', view: settingsView }];

/**
 * @param {{webAppUrl:string, googleClientId?:string, devToken?:string, turnstileSiteKey?:string, onSaveSiteKey?:Function,
 *          auth?:{signIn:(container:HTMLElement)=>Promise<string>, getToken?:()=>string|Promise<string>}}} boot
 * `boot.auth` lets a host (the stand-alone /admin/ page) bring its own sign-in; without it the dashboard's Google sign-in is used.
 */
export function mountAdmin(root, boot) {
    let token = '';
    let disposed = false;
    const api = createApi(boot.webAppUrl, () => (boot.auth && boot.auth.getToken ? boot.auth.getToken() : token));

    function loginScreen(msg) {
        const holder = h('div', { class: 'd-flex justify-content-center my-3' });
        root.replaceChildren(h('div', { class: 'card card-body shadow-sm mx-auto text-center', style: { maxWidth: '420px' } },
            h('h5', { text: 'Contact inbox' }),
            h('p', { class: 'text-muted small', text: 'Sign in with the Google account that owns the contact script (or one you added as an admin).' }),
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
            if (e.name === 'AuthError') { token = ''; loginScreen('That account is not allowed to open this inbox, or the sign-in expired. Try again.'); return; }
            root.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }),
                h('button', { class: 'btn btn-outline-secondary', text: 'Try again', onclick: start }));
        }
    }

    function shell(info) {
        // The Settings tab is the owner's (site-wide settings): staff see the work (messages, submissions, bookings …), not the setup. The script refuses their saves as well.
        const TABS = ALL_TABS.filter((t) => t.id !== 'settings' || info.owner);
        const content = h('div', { class: 'sjc-shell' });
        const ctx = { api, info, boot, expired: () => { token = ''; loginScreen('Your sign-in expired. Please sign in again.'); } };
        const show = async (tab) => {
            content.replaceChildren(h('p', { class: 'text-muted p-3', text: 'Loading…' }));
            try { await tab.view(content, ctx); } catch (e) {
                if (e instanceof AuthError || e.name === 'AuthError') { ctx.expired(); return; }
                content.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }));
            }
        };
        ctx.go = (id) => show(TABS.find((t) => t.id === id) || TABS[0]);
        info.email = info.email || emailFromToken(token);
        root.replaceChildren(content);
        show(TABS[0]);
    }

    loginScreen();
    return () => { disposed = true; };
}
