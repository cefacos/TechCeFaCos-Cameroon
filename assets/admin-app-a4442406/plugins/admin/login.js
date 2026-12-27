/**
 * login.js — the front door (/login.html): one "Sign in with Google" for everybody. Afterwards the page asks the plugins' scripts whether this account is one of the site's
 * administrators: an administrator goes on to /admin/, anybody else (a customer) to /portal/. The Firebase session is shared by the three pages (same address), so there is no second sign-in.
 */
import { probeAccess, editorLink } from './shell.js';
import { teamHash } from './team_hash.js';
export { editorLink };

const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else el.setAttribute(k, v); }
    el.append(...kids.flat().filter((x) => x != null));
    return el;
};
const SCRIPT_URL = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;

/** The Apps Script plugins that have an admin console (the others never accept a sign-in token). */
export const adminPlugins = (config) => (config.plugins || []).filter((p) => SCRIPT_URL.test(p.webAppUrl || ''));

/** true when the account may open at least one plugin's admin (the owner, or staff on that plugin's own Access list). Unknown answers (offline, slow) do NOT count: sending a customer to the admin page would only show them the refusal. */
export async function isAdministrator(config, token, opts = {}) {
    const list = adminPlugins(config);
    if (!list.length) return false;
    const answers = await probeAccess(list, token, { ...opts, unknownAs: false });
    return [...answers.values()].some(Boolean);          // the owner or staff of at least one plugin: the workspace; everybody else goes to the account page
}

const T = {
    en: { sign: 'Sign in with your Google account.', account: 'Account', signing: 'Signing you in…', editors: 'Part of the team? Open the editor' },
    ar: { sign: 'سجّل الدخول بحساب Google الخاص بك.', account: 'الحساب', signing: 'جارٍ تسجيل دخولك…', editors: 'عضو في الفريق؟ افتح المحرر' },
};
/** ?l=ar (the Sign-in button of an Arabic page adds it), else the page's own language, else the browser's. */
export const pickLang = (config = {}) => {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('l') : '';
    const raw = String(q || config.lang || (typeof document !== 'undefined' && document.documentElement.getAttribute('lang')) || (typeof navigator !== 'undefined' && navigator.language) || 'en').toLowerCase();
    return raw.indexOf('ar') === 0 ? 'ar' : 'en';
};

export function mountLogin(root, config, auth, go = (path) => location.replace(path)) {
    const lang = pickLang(config), t = T[lang];
    const toEditor = editorLink(config.edit, config.siteName || (config.title || '').replace(/\s—\sAdmin$/, ''));
    if (toEditor && typeof location !== 'undefined' && new URLSearchParams(location.search).get('editor') === '1') { go(toEditor); return; }          // /login/?editor=1 — the Editors' address: straight to the builder, which signs them in
    document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    const holder = h('div', { class: 'd-flex flex-column align-items-center my-3' });
    root.replaceChildren(h('div', { class: 'card card-body shadow-sm mx-auto text-center adm-login' },
        h('h5', { text: (config.title || t.account).replace(/\s—\sAdmin$/, '') }),
        h('p', { class: 'text-muted small', text: t.sign }),
        holder,
        editorLink(config.edit, config.siteName || (config.title || '').replace(/\s—\sAdmin$/, '')) ? h('a', { class: 'small mt-2', href: editorLink(config.edit, config.siteName || (config.title || '').replace(/\s—\sAdmin$/, '')), text: t.editors }) : null));
    auth.signIn(holder).then(async () => {
        root.replaceChildren(h('div', { class: 'container py-5 text-center text-muted', text: t.signing }));
        const admin = await isAdministrator(config, await auth.getToken());
        if (!admin && toEditor && Array.isArray(config.team) && config.team.length) {          // a member of the team (an author) goes on to the editor, not to the customers' page
            const me = String((auth.email && auth.email()) || '');
            if (me && config.team.includes(await teamHash(me, config.edit.siteId))) { go(`${toEditor}&hint=${encodeURIComponent(me)}`); return; }
        }
        go((admin ? 'admin/' : 'portal/') + (lang === 'ar' ? '?l=ar' : ''));
    }).catch((e) => {
        const msg = h('p', { class: 'text-danger small', text: e.message || String(e) });
        if (holder.isConnected) holder.replaceChildren(msg);
        else root.replaceChildren(h('div', { class: 'container py-5 text-center' }, msg, h('button', { type: 'button', class: 'btn btn-outline-primary btn-sm', text: 'Try again', onclick: () => location.reload() })));          // the sign-in screen is gone: say so with a way back, not a message in a detached box
    });
}
