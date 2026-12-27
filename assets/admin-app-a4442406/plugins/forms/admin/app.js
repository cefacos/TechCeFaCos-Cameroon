/**
 * app.js — the Forms manager: sign-in → tabs (Submissions, Statistics, Settings). Mounted into the admin window inside the builder and into the
 * Forms card of the stand-alone /admin/ page (plugins/admin/shell.js, which hands over `boot.auth`).
 *
 * `boot.forms` (builder only): { getDefinitions(): {forms, conflicts, skipped} } — the forms found in the site's pages. They are pushed to the script as soon as
 * the manager opens, so a form that was just published is known to the script before the first visitor answers it.
 */
import { h, toast } from './dom.js';
import { createApi, AuthError } from './api.js';
import { signIn, emailFromToken } from './auth.js';
import { submissionsView } from './submissions.js';
import { statsView } from './stats.js';
import { settingsView } from './settings.js';
import { describeSync } from '../src/collect.js';
import { syncTurnstileSecret } from '../../shared/turnstile-sync.js';

const ALL_TABS = [
    { id: 'submissions', label: 'Submissions', icon: 'table', view: submissionsView },
    { id: 'stats', label: 'Statistics', icon: 'bar-chart', view: statsView },
    { id: 'settings', label: 'Settings', icon: 'gear', view: settingsView },
];

export function mountAdmin(root, boot) {
    let token = '';
    let disposed = false;
    const api = createApi(boot.webAppUrl, () => (boot.auth && boot.auth.getToken ? boot.auth.getToken() : token), 'forms');

    function loginScreen(msg) {
        const holder = h('div', { class: 'd-flex justify-content-center my-3' });
        root.replaceChildren(h('div', { class: 'card card-body shadow-sm mx-auto text-center', style: { maxWidth: '420px' } },
            h('h5', { text: 'Forms' }),
            h('p', { class: 'text-muted small', text: 'Sign in with the Google account that owns the forms script (or one you added as an admin).' }),
            msg ? h('div', { class: 'alert alert-warning small', text: msg }) : null, holder));
        (boot.auth ? boot.auth.signIn(holder) : signIn(holder, boot)).then((t) => { if (disposed) return; token = t; start(); })
            .catch((e) => { holder.replaceChildren(h('div', { class: 'text-danger small', text: e.message })); });
    }

    /** Sends the forms found in the site's pages to the script (builder only). Never blocks opening the manager. */
    async function pushDefinitions() {
        if (!boot.forms || !boot.forms.getDefinitions) return;
        const found = boot.forms.getDefinitions();
        if (!found.forms.length && !found.conflicts.length && !found.skipped.length) return;
        try {
            const r = found.forms.length ? await api({ action: 'saveForms', forms: found.forms }) : { saved: [], skipped: [] };
            r.skipped = (r.skipped || []).filter((k) => k.code !== 'forbidden');          // an Editor's builder also holds other people's forms
            const warn = found.conflicts.length || found.skipped.length || r.skipped.length;
            if (warn) toast(describeSync(r, found), 'warning');
        } catch (e) { if (e.name === 'AuthError') throw e; toast('Could not send your forms: ' + e.message, 'warning'); }
    }

    async function start() {
        root.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
        try {
            await pushDefinitions();
            const info = await api({ action: 'info' });
            if (disposed) return;
            await syncTurnstileSecret({ api, info, boot });          // after a reinstall the script has no secret: send it again if the builder has the check on
            if (disposed) return;          // the panel was closed during that step: nothing may be mounted over the next one
            shell(info);
        } catch (e) {
            if (disposed) return;
            if (e.name === 'AuthError') { token = ''; loginScreen('That account is not allowed to open these forms, or the sign-in expired. Try again.'); return; }
            root.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }), h('button', { class: 'btn btn-outline-secondary', text: 'Try again', onclick: start }));
        }
    }

    function shell(info) {
        // The Settings tab is the owner's (site-wide settings): staff see the work (messages, submissions, bookings …), not the setup. The script refuses their saves as well.
        const TABS = ALL_TABS.filter((t) => t.id !== 'settings' || info.owner);
        const content = h('div', { class: 'sjf-pane' });
        const nav = h('nav', { class: 'sjc-folders', 'aria-label': 'Forms' });
        const ctx = { api, info, boot, formId: (info.forms[0] || {}).id || '' };
        ctx.form = () => info.forms.find((f) => f.id === ctx.formId) || info.forms[0] || null;
        ctx.refresh = async () => { const fresh = await api({ action: 'info' }); info.forms = fresh.forms; info.settings = fresh.settings; return info; };
        let current = TABS[0];
        const show = async (tab) => {
            current = tab;
            [...nav.querySelectorAll('.sjc-folder')].forEach((b) => b.classList.toggle('active', b.dataset.tab === tab.id));
            content.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
            try { await tab.view(content, ctx); } catch (e) {
                if (e instanceof AuthError || e.name === 'AuthError') { token = ''; loginScreen('Your sign-in expired. Please sign in again.'); return; }
                content.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }));
            }
        };
        ctx.go = (id) => show(TABS.find((t) => t.id === id) || TABS[0]);
        ctx.reload = () => show(current);
        nav.append(h('div', { class: 'sjc-folders-head', text: 'Forms' }),
            ...TABS.map((t) => h('button', { type: 'button', class: 'sjc-folder', 'data-tab': t.id, onclick: () => show(t) }, h('i', { class: `bi bi-${t.icon}` }), h('span', { class: 'sjc-folder-name', text: t.label }))),
            h('div', { class: 'sjc-folders-spacer' }),
            h('div', { class: 'sjc-folders-foot small text-muted', text: info.email || emailFromToken(token) }));
        root.replaceChildren(h('div', { class: 'sjf-shell' }, nav, content));
        show(TABS[0]);
    }

    loginScreen();
    return () => { disposed = true; };
}
