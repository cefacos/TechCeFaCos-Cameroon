/**
 * app.js — the Comments admin: sign-in → moderation folders + settings. Mounted into a modal inside the builder dashboard (mount.js) and into the Comments
 * card of the stand-alone /admin/ page (plugins/admin/shell.js). Same host contract as the Contact admin (`boot.auth` brings the page's sign-in).
 */
import { h } from '../../contact/admin/dom.js';
import { createApi, AuthError } from '../../contact/admin/api.js';
import { signIn, emailFromToken } from '../../contact/admin/auth.js';
import { moderationView } from './moderation.js';
import { settingsView } from './settings.js';
import { syncTurnstileSecret } from '../../shared/turnstile-sync.js';

const ALL_TABS = [{ id: 'moderation', view: moderationView }, { id: 'settings', view: settingsView }];

export function mountAdmin(root, boot) {
    let token = '';
    let disposed = false;
    const api = createApi(boot.webAppUrl, () => (boot.auth && boot.auth.getToken ? boot.auth.getToken() : token), 'comments');

    function loginScreen(msg) {
        const holder = h('div', { class: 'd-flex justify-content-center my-3' });
        root.replaceChildren(h('div', { class: 'card card-body shadow-sm mx-auto text-center', style: { maxWidth: '420px' } },
            h('h5', { text: 'Comments & Reactions' }),
            h('p', { class: 'text-muted small', text: 'Sign in with the Google account that owns the comments script (or one you added as an admin).' }),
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
            if (e.name === 'AuthError') { token = ''; loginScreen('That account is not allowed to open the comments admin, or the sign-in expired. Try again.'); return; }
            root.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }), h('button', { class: 'btn btn-outline-secondary', text: 'Try again', onclick: start }));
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
