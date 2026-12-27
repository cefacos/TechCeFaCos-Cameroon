/**
 * shell.js — the stand-alone admin page (/admin/): one sign-in, a tab for every installed plugin. Each tab mounts the SAME admin module the
 * builder's dashboard uses (plugins/<id>/admin/app.js → mountAdmin(container, boot)); only the sign-in differs: here `boot.auth` brings the
 * page's Firebase sign-in, so the plugin shows no second login.
 *
 *   config = { title, plugins: [{ id, title?, webAppUrl, turnstileSiteKey? }] }       (admin-config.json — nothing secret in it)
 *   auth   = { signIn(container) → Promise, getToken() → Promise<string>, email?(), signOut?(), otherAccount?(container) → Promise<token> }
 *   otherAccount: when a plugin's script refuses the page's account (it belongs to another Google account), that plugin's tab offers this second sign-in;
 *   its token is used for that plugin only, the rest of the page keeps the page's account.
 */
/** The website's address (https only; an address typed without the last slash is still the folder): given by the builder, or — on the live /admin/ page — one level above this page. Plugins use it for links in their emails. */
export function siteRoot(config) {
    try {
        const u = new URL(config.siteUrl || (config.embedded ? '' : '../'), location.href);
        return u.protocol === 'https:' ? u.origin + (u.pathname.endsWith('/') ? u.pathname : config.siteUrl && !/\.[a-z0-9]+$/i.test(u.pathname) ? u.pathname + '/' : u.pathname.replace(/[^/]*$/, '')) : '';
    } catch (_) { return ''; }
}

const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
        if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v);
    }
    el.append(...kids.flat().filter((x) => x != null));
    return el;
};

/** What the page knows how to open. Add a line here when a plugin gets an admin module on the shared `boot` contract. */
export const PLUGIN_ADMINS = {
    contact: { title: 'Contact', icon: 'envelope-paper', desc: 'Read and answer the messages sent from your contact forms, and set up email alerts and spam protection.', css: '../contact/admin/admin.css', load: () => import('../contact/admin/app.js').then((m) => m.mountAdmin) },
    forms: { title: 'Forms', icon: 'ui-checks-grid', desc: 'Read the answers sent from your forms in a table with a column per question, set statuses and notes, see statistics, and choose who is emailed.', css: ['../contact/admin/admin.css', '../forms/admin/admin.css'], load: () => import('../forms/admin/app.js').then((m) => m.mountAdmin) },
    helpdesk: { title: 'Helpdesk', icon: 'headset', fill: true, desc: 'Answer your customers in one place: Live Chat conversations and Contact messages as tickets, with notes, statuses, assignees, saved replies and a customer list.', css: ['../contact/admin/admin.css', '../helpdesk/admin/admin.css'], load: () => import('../helpdesk/admin/app.js').then((m) => m.mountAdmin) },
    enrolment: { title: 'Enrolment', icon: 'person-check', desc: 'See who applied for your courses, open receipts, approve or revoke access, and follow grades, certificates and reports.', css: ['../contact/admin/admin.css', '../events/admin/admin.css'], load: () => import('../education/enrol/admin/app.js').then((m) => m.mountAdmin) },
    events: { title: 'Events', icon: 'calendar-event', desc: 'Add and edit events, see who registered, check people in, message attendees and watch the numbers.', css: ['../contact/admin/admin.css', '../events/admin/admin.css'], load: () => import('../events/admin/app.js').then((m) => m.mountAdmin) },
    livechat: { title: 'Live Chat', icon: 'chat-dots', fill: true, desc: 'Answer your visitors in real time: conversations, replies, sound and desktop alerts, and the chat window’s settings.', css: '../livechat/admin/admin.css', load: () => import('../livechat/admin/app.js').then((m) => m.mountAdmin) },
    newsletter: { title: 'Newsletter', icon: 'envelope-heart', desc: 'Write and send newsletters, manage your subscribers, and set how emails are sent and how signups are protected.', css: ['../contact/admin/admin.css', '../newsletter/admin/admin.css'], load: () => import('../newsletter/admin/app.js').then((m) => m.mountAdmin) },
    booking: { title: 'Booking', icon: 'calendar-check', desc: 'See and manage your appointments, move or cancel them, and set your team, hours, services and booking rules.', css: ['../contact/admin/admin.css', '../booking/admin/admin.css'], load: () => import('../booking/admin/app.js').then((m) => m.mountAdmin) },
    push: { title: 'Push', short: 'Push', icon: 'bell', desc: 'Send a notification to the visitors who allowed them, and see how many received it.', css: '../contact/admin/admin.css', load: () => import('../push/admin/app.js').then((m) => m.mountAdmin) },
    comments: { title: 'Comments & Reactions', short: 'Comments', icon: 'chat-square-text', desc: 'Approve, hide or delete visitors’ comments, handle reports, and set moderation, email alerts and spam protection. Reactions on your articles are switched on in each article’s settings.', css: '../contact/admin/admin.css', load: () => import('../comments/admin/app.js').then((m) => m.mountAdmin) },
};

function ensureCss(href) {
    const abs = new URL(href, import.meta.url).href;
    if ([...document.querySelectorAll('link[rel=stylesheet]')].some((l) => l.href === abs)) return;
    document.head.append(h('link', { rel: 'stylesheet', href: abs }));
}

/** The "Edit this site" link: the builder's address with the ids of this site's Drive backup. '' unless every part is acceptable (same rules as the builder applies). */
const SITE_ID = /^[A-Za-z0-9_-]{8,80}$/;
const SCRIPT_URL = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
// eslint-disable-next-line security/detect-unsafe-regex -- anchored, every part bounded
const hostOfSite = (v) => { const h = String(v || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, ''); return /^(?:[a-z0-9-]{1,63}\.)+[a-z]{2,24}$/.test(h) ? h : ''; };
export function editLink(edit) {
    if (!edit || typeof edit !== 'object') return '';
    let u;
    try { u = new URL(edit.builder); } catch (_) { return ''; }
    const local = ['localhost', '127.0.0.1'].includes(u.hostname);
    if (!(u.protocol === 'https:' || (u.protocol === 'http:' && local)) || !SITE_ID.test(edit.siteId || '') || !SCRIPT_URL.test(edit.script || '')) return '';
    return `${u.origin}${u.pathname}#open=latest&site=${encodeURIComponent(edit.siteId)}&script=${encodeURIComponent(edit.script)}${edit.name ? `&name=${encodeURIComponent(Array.from(String(edit.name)).filter((c) => c.charCodeAt(0) > 31 && c !== '<' && c !== '>').join('').trim().slice(0, 80))}` : ''}${hostOfSite(edit.domain) ? `&domain=${encodeURIComponent(hostOfSite(edit.domain))}` : ''}`;
}

/** The owner's browser remembers that they signed in here and keeps the "Edit this site" link, so every page of the site can show an "Edit with Builder" button (edit-pill.js).
 *  Only the owner, only when there is an editor link (Drive sync on); anybody else, or no link, clears it. Remembered for 30 days. */
export const OWNER_EDIT_KEY = 'sj-owner-edit';
export function rememberOwnerEdit(link, isOwner, { storage = (typeof localStorage !== 'undefined' ? localStorage : null), now = Date.now() } = {}) {
    try {
        if (!storage) return false;
        if (!link || !isOwner) { storage.removeItem(OWNER_EDIT_KEY); return false; }
        storage.setItem(OWNER_EDIT_KEY, JSON.stringify({ link, until: now + 30 * 86400000 }));
        return true;
    } catch (_) { return false; }                                                   // storage blocked: the button simply does not appear
}

/** The builder's own address (the dashboard), when it is a safe one: https, or http on this computer. '' otherwise. */
export function builderLink(url) {
    let u;
    try { u = new URL(url); } catch (_) { return ''; }
    const local = ['localhost', '127.0.0.1'].includes(u.hostname);
    return u.protocol === 'https:' || (u.protocol === 'http:' && local) ? `${u.origin}${u.pathname}` : '';
}

const hex = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : '');
const safeLogo = (v) => (/^(data:image\/(png|jpe?g|gif|webp|svg\+xml|avif);base64,[a-z0-9+/=]+|https:\/\/[^\s"'<>]+)$/i.test(v || '') ? v : '');

/** The site's own look: header colours and accent from the theme, the logo, the site name. Everything optional; an unstyled config still works. */
function applyBrand(config, root) {
    const t = config.theme || {};
    // Embedded in the builder: only this window takes the site's colours (the builder itself must not change).
    const target = config.embedded ? root : document.documentElement;
    const set = (k, v) => { if (hex(v)) target.style.setProperty(k, v); };
    set('--adm-accent', t.accent); set('--adm-bar-bg', t.headerBg); set('--adm-bar-fg', t.headerText);
    if (!config.embedded) document.body.classList.add('adm');
}

/**
 * Asks every plugin's script whether it lets this account in, with its cheap `info` action (every admin script answers { ok:false, code:'auth' } to an account it does not allow).
 * Returns a Map: plugin id → true (allowed) / false (refused) / `unknownAs` (no clear answer; true by default). The admin page uses the default: only a clear "auth" refusal hides a plugin,
 * and the plugin's own screen deals with offline or slow scripts. The login page asks for `unknownAs: false`. A script that does not answer within `waitMs` is unknown.
 */
export async function probeAccess(plugins, token, { fetchFn = (typeof fetch === 'function' ? fetch : null), waitMs = 12000, unknownAs = true } = {}) {
    const out = new Map();
    out.answered = 0; out.owners = new Set();                                   // the plugins whose script belongs to this very account: only the site's owner opens the admin page
    await Promise.all((plugins || []).map(async (p) => {
        out.set(p.id, unknownAs);
        if (!fetchFn || !token) return;
        let timer;
        try {
            const reply = await Promise.race([
                fetchFn(p.webAppUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'info', idToken: token }) }).then((r) => r.json()),
                new Promise((resolve) => { timer = setTimeout(() => resolve(null), waitMs); }),
            ]);
            if (reply && reply.ok === false && reply.code === 'auth') out.set(p.id, false);
            else if (reply && reply.ok === true) { out.set(p.id, true); out.answered++; if (reply.owner === true || p.id === 'push') out.owners.add(p.id); }          // Push answers only its owner
        } catch (_) { /* unknown: leave it shown */ } finally { clearTimeout(timer); }
    }));
    return out;
}

/** The address that opens the builder with the team's project (for Editors and Admins of the Drive helper), from the site's `edit` settings; '' when the site has none or it is not a safe address. */
export function editorLink(edit, name = '') {
    try {
        if (!edit || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(edit.script || '') || !/^[A-Za-z0-9_-]{1,60}$/.test(edit.siteId || '')) return '';
        const u = new URL(edit.builder);
        const local = ['localhost', '127.0.0.1'].includes(u.hostname);
        if (!(u.protocol === 'https:' || (u.protocol === 'http:' && local))) return '';
        const q = new URLSearchParams({ helper: edit.script, site: edit.siteId, ...(name ? { name: String(name).slice(0, 80) } : {}) });
        return `${u.origin}${u.pathname}#team?${q.toString()}`;
    } catch (_) { return ''; }
}

export function mountAdminShell(root, config, auth, registry = PLUGIN_ADMINS) {
    applyBrand(config, root);
    const logoSrc = safeLogo(config.logo);
    let editUrl = editLink(config.edit);                  // (gets the signed-in account's address added after the sign-in, so the builder's Google sign-in picks that account)
    let teamEditUrl = editorLink(config.edit, config.siteName || String(config.title || '').replace(/\s—\sAdmin$/, ''));          // staff who are also on the site's team (Editors) get the way into the builder
    const builderUrl = builderLink(config.builder || (config.edit && config.edit.builder));          // without Drive sync there is only this plain link to the dashboard
    const brand = () => h('div', { class: 'adm-brand' }, logoSrc ? h('img', { src: logoSrc, alt: '' }) : null, h('span', { text: config.title || 'Admin' }));
    let disposed = false;
    let dispose = null;
    let isOwner = true;                                  // false for staff: somebody accepted by some plugin scripts but owning none of them
    const known = (config.plugins || []).filter((p) => registry[p.id] && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(p.webAppUrl || ''));

    function login() {
        const holder = h('div', { class: 'd-flex flex-column align-items-center my-3' });
        root.replaceChildren(h('div', { class: 'card card-body shadow-sm mx-auto text-center adm-login' },
            logoSrc ? h('img', { src: logoSrc, alt: '', class: 'mx-auto' }) : null,
            h('h5', { text: config.title || 'Admin' }),
            h('p', { class: 'text-muted small', text: 'Sign in with the Google account that owns your site’s plugins (or one you added as an admin).' }),
            holder));
        auth.signIn(holder).then(() => { if (!disposed) start(); })
            .catch((e) => holder.replaceChildren(h('div', { class: 'text-danger small', text: e.message || String(e) })));
    }

    /** After the sign-in: find out which plugins this account may open. Somebody who may open none is not an administrator (a customer who found the address): no menu, no plugin names. */
    async function start() {
        let allowed = known, refused = [];
        if (!config.embedded && known.length) {                                       // the builder's own dashboard window is the owner's: no check there
            root.replaceChildren(h('div', { class: 'container py-5 text-center text-muted', text: 'Checking your access…' }));
            const ok = await probeAccess(known, await auth.getToken());
            if (disposed) return;
            allowed = known.filter((p) => ok.get(p.id) !== false);
            refused = known.filter((p) => ok.get(p.id) === false);
            if (!allowed.length) { notAdmin(); return; }
            // Roles are per plugin: each script's own Access list says who may open it. Somebody who owns none of them is STAFF here: only their plugins, nothing about the others,
            // no way to the builder. (Scripts that did not answer at all never make the owner look like staff.)
            isOwner = !ok.answered || ok.owners.size > 0;
            if (!isOwner) refused = [];
        }
        if (!config.embedded) {
            const me = String((auth.email && auth.email()) || '');
            if (editUrl && /^[^\s@<>&#"'\\]{1,64}@[^\s@<>&#"'\\]{1,190}\.[^\s@<>&#"'\\]{2,24}$/.test(me) && !/[#&]hint=/.test(editUrl)) editUrl += `&hint=${encodeURIComponent(me)}`;
            if (teamEditUrl && /^[^\s@<>&#"'\\]{1,64}@[^\s@<>&#"'\\]{1,190}\.[^\s@<>&#"'\\]{2,24}$/.test(me) && !/[#&?]hint=/.test(teamEditUrl)) teamEditUrl += `&hint=${encodeURIComponent(me)}`;          // the address only (never a token): Google then goes straight to this account
            rememberOwnerEdit(editUrl, isOwner);
        }
        tabs(allowed, refused);
    }

    function notAdmin() {
        rememberOwnerEdit('', false);                       // a different account signed in here: the owner's button must not stay
        const email = (auth.email && auth.email()) || '';
        const portal = config.portalUrl || '../portal/';
        root.replaceChildren(h('div', { class: 'card card-body shadow-sm mx-auto text-center adm-login' },
            logoSrc ? h('img', { src: logoSrc, alt: '', class: 'mx-auto' }) : null,
            h('h5', { text: 'This account is not an administrator' }),
            h('p', { class: 'text-muted small', text: (email ? `You are signed in as ${email}. ` : '') + 'This page is for the people who run the site. Your own page is the account page.' }),
            h('div', { class: 'd-flex flex-wrap gap-2 justify-content-center' },
                config.portal === false ? null : h('a', { class: 'btn btn-primary', href: portal, text: 'Go to my account' }),
                auth.signOut ? h('button', { type: 'button', class: 'btn btn-outline-secondary', text: 'Sign out', onclick: () => signOut() }) : null)));
    }

    function tabs(known, refused = []) {
        if (!known.length) {
            root.replaceChildren(h('div', { class: 'container py-5' }, h('div', { class: 'alert alert-info', text: 'No plugin with an admin page is set up for this site yet.' })));
            return;
        }
        const body = h('div', { class: 'mt-3' });
        const nav = h('ul', { class: 'nav adm-rail' });
        let signedInOnce = false, shownTab = 0;          // shownTab: which tab the page is on, so a plugin that loads late for an earlier tab is dropped
        const otherTokens = new Map();                  // plugin id → that plugin's own Google token (kept while this page is open, so switching tabs does not ask again)
        const show = async (p, li) => {
            [...nav.children].forEach((x) => x.firstChild.classList.remove('active'));
            li.firstChild.classList.add('active');
            if (dispose) { try { dispose(); } catch (_) { /* ignore */ } dispose = null; }
            const myTab = ++shownTab;
            const reg = registry[p.id];
            [].concat(reg.css || []).forEach(ensureCss);
            const holder = h('div', { class: 'sjc-admin' + (reg.fill ? ' adm-fill' : '') });
            body.replaceChildren(holder);
            signedInOnce = false;
            let other = otherTokens.get(p.id) || '';                                  // this plugin's own Google sign-in, when its script belongs to another account
            try {
                const mount = await reg.load();
                if (disposed || myTab !== shownTab) return;          // another tab was opened while this one was loading
                dispose = mount(holder, {
                    ...((config.extras && config.extras[p.id]) || {}),                           // what only the builder knows (spam-check keys, ways to save them)
                    webAppUrl: p.webAppUrl, turnstileSiteKey: p.turnstileSiteKey || '', pushKey: p.pushKey || '', siteUrl: siteRoot(config),
                    siblings: config.plugins || [],                                               // the other installed plugins (the Helpdesk reads Live Chat and Contact through their web apps)
                    // a plugin may bring its own sign-in (the builder gives Push one its older helper scripts understand); the page's sign-in is the rule
                    auth: (config.extras && config.extras[p.id] && config.extras[p.id].auth) || {
                        getToken: () => (other ? Promise.resolve(other) : auth.getToken()),
                        // The shell already signed in. A second call means the script refused this account: offer the plugin its own account instead of looping.
                        signIn: (container) => {
                            if (!signedInOnce) { signedInOnce = true; return Promise.resolve(auth.getToken()); }
                            other = ''; otherTokens.delete(p.id);
                            if (!auth.otherAccount) {
                                container.replaceChildren(h('p', { class: 'text-danger small', text: 'This Google account is not allowed to open this admin, or the sign-in expired.' }),
                                    h('button', { class: 'btn btn-outline-secondary btn-sm', text: 'Sign out and try another account', onclick: signOut }));
                                return new Promise(() => {});
                            }
                            const holder = h('div', { class: 'd-flex justify-content-center my-2' });
                            container.replaceChildren(h('div', { class: 'w-100 text-center' },
                                h('p', { class: 'small text-muted mb-2', text: 'This Google account cannot open this plugin: it belongs to another account. Sign in with that account to open it. The rest of this page stays signed in as you.' }),
                                holder,
                                h('p', { class: 'small text-muted mb-0', text: 'Tip: the owner can also add your email to the plugin’s Access list.' })));
                            return auth.otherAccount(holder).then((t) => { other = t; otherTokens.set(p.id, t); return t; });
                        },
                    },
                });
            } catch (e) { holder.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message || String(e) })); }
        };
        const pluginLis = new Map();
        const email = (auth.email && auth.email()) || '';

        /** The landing page: one card for every plugin that has an admin page on this site. */
        const showHome = (li) => {
            shownTab++;
            [...nav.children].forEach((x) => x.firstChild.classList.remove('active'));
            li.firstChild.classList.add('active');
            if (dispose) { try { dispose(); } catch (_) { /* ignore */ } dispose = null; }
            body.replaceChildren(...[h('div', { class: 'adm-home' },
                h('h1', { class: 'adm-home-title', text: 'Welcome' }),
                h('p', { class: 'text-muted', text: email ? `Signed in as ${email}. Choose what you want to manage.` : 'Choose what you want to manage.' }),
                h('div', { class: 'adm-cards' }, known.map((p) => h('a', { class: 'adm-card', href: '#' + p.id, onclick: (e) => { e.preventDefault(); show(p, pluginLis.get(p.id)); } },
                    h('span', { class: 'adm-card-icon' }, h('i', { class: `bi bi-${registry[p.id].icon}` })),
                    h('span', { class: 'adm-card-title', text: p.title || registry[p.id].title }),
                    h('span', { class: 'adm-card-desc', text: registry[p.id].desc || '' }),
                    h('span', { class: 'adm-card-go' }, 'Open ', h('i', { class: 'bi bi-arrow-right' })))))),
                // plugins whose script belongs to another Google account stay reachable (their tab offers that account's own sign-in), but out of the way
                refused.length ? h('div', { class: 'adm-other mt-4' },
                    h('p', { class: 'small text-muted mb-2', text: 'These plugins do not accept this account. If their script belongs to another Google account, you can sign in with that one:' }),
                    h('div', { class: 'd-flex flex-wrap gap-2' }, refused.map((p) => h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', text: p.title || registry[p.id].title, onclick: () => show(p, pluginLis.get(p.id)) })))) : null].filter(Boolean));          // nothing to add: replaceChildren(null) would write the word "null"
        };

        const multi = known.length > 1 || refused.length > 0;                       // a menu and a home page when there is more than one thing to choose from
        let homeLi = null;
        if (multi) {
            homeLi = h('li', { class: 'nav-item' });
            homeLi.append(h('a', { class: 'nav-link', href: '#home', onclick: (e) => { e.preventDefault(); showHome(homeLi); } }, h('i', { class: 'bi bi-grid-3x3-gap' }), h('span', { text: 'Home' })));
            nav.append(homeLi);
        }
        known.forEach((p) => {
            const li = h('li', { class: 'nav-item' });
            li.append(h('a', { class: 'nav-link', href: '#' + p.id, onclick: (e) => { e.preventDefault(); show(p, li); } }, h('i', { class: `bi bi-${registry[p.id].icon}` }), h('span', { text: registry[p.id].short || p.title || registry[p.id].title })));
            nav.append(li);
            pluginLis.set(p.id, li);
        });
        refused.forEach((p) => { const li = h('li', { class: 'nav-item' }); li.append(h('a', { class: 'nav-link', href: '#' + p.id })); pluginLis.set(p.id, li); });       // not in the menu; only used when its button is pressed
        root.replaceChildren(
            h('header', { class: 'adm-bar' }, brand(), h('div', { class: 'adm-grow' }),
                config.embedded && builderLink(config.siteUrl) ? h('a', { class: 'adm-edit', href: builderLink(config.siteUrl), target: '_blank', rel: 'noopener', title: 'Open your website' }, h('i', { class: 'bi bi-house' }), h('span', { text: 'View site' })) : null,
                config.embedded ? h('button', { type: 'button', class: 'adm-edit', title: 'Back to the builder dashboard', onclick: () => config.onClose && config.onClose() }, h('i', { class: 'bi bi-speedometer2' }), h('span', { text: 'Dashboard' })) : null,
                config.embedded ? null : h('a', { class: 'adm-edit', href: '../', title: 'Open your website' }, h('i', { class: 'bi bi-house' }), h('span', { text: 'Your site' })),
                config.embedded || config.portal === false ? null : h('a', { class: 'adm-edit', href: config.portalUrl || '../portal/', title: 'Your own account page: your registrations and messages' }, h('i', { class: 'bi bi-person-circle' }), h('span', { text: 'My account' })),
                config.embedded ? null : !isOwner ? (teamEditUrl ? h('a', { class: 'adm-edit', href: teamEditUrl, target: '_blank', rel: 'noopener', title: 'If you are an Editor of the site’s team, this opens the site in the builder' }, h('i', { class: 'bi bi-pencil-square' }), h('span', { text: 'Edit this site' })) : null) : editUrl ? h('a', { class: 'adm-edit', href: editUrl, target: '_blank', rel: 'noopener', title: 'Open your site in the builder to edit and publish it' }, h('i', { class: 'bi bi-pencil-square' }), h('span', { text: 'Edit this site' }))
                    : (builderUrl ? h('a', { class: 'adm-edit', href: builderUrl, target: '_blank', rel: 'noopener', title: 'Open the builder dashboard' }, h('i', { class: 'bi bi-speedometer2' }), h('span', { text: 'Builder' })) : null),
                h('div', { class: 'adm-user' }, email ? h('span', { class: 'adm-avatar', 'aria-hidden': 'true', text: (Array.from(email)[0] || '?').toUpperCase() }) : null,
                    h('span', { class: 'adm-user-email', text: email }),
                    config.embedded ? null : h('span', { class: 'adm-role small text-muted', text: isOwner ? 'Owner' : 'Staff' }),
                    auth.signOut ? h('a', { href: '#', text: 'Sign out', onclick: (e) => { e.preventDefault(); signOut(); } }) : null)),
            h('div', { class: 'adm-body' }, multi ? nav : null, h('div', { class: 'adm-content' }, body)));
        const want = known.findIndex((p) => (config.embedded ? config.start : location.hash.replace(/^#/, '')) === p.id);
        if (want >= 0) show(known[want], nav.querySelectorAll('li')[(homeLi ? 1 : 0) + want]);
        else if (homeLi) showHome(homeLi);
        else show(known[0], pluginLis.get(known[0].id));
    }

    async function signOut() { rememberOwnerEdit('', false); try { await auth.signOut(); } finally { if (dispose) { try { dispose(); } catch (_) { /* ignore */ } dispose = null; } login(); } }

    login();
    return () => { disposed = true; if (dispose) { try { dispose(); } catch (_) { /* ignore */ } } root.replaceChildren(); };
}
