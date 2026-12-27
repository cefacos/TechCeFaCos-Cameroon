/**
 * portal.js — the customer's own page (/portal/): sign in with Google, then see what THEY did on this site: their event registrations (and cancel one), and their
 * messages to the site (Helpdesk tickets, as a plain status). Everything comes from the owner's own scripts, which look people up by the e-mail address the sign-in proves
 * and return only that person's rows. Nothing here is administrative: an administrator also gets a link to /admin/.
 *
 *   config = the admin-config.json (title, firebase, plugins: [{ id, webAppUrl }]) — the same public file the admin page reads.
 */
import { adminPlugins, isAdministrator } from './login.js';

const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v); }
    el.append(...kids.flat().filter((x) => x != null));
    return el;
};

const T = {
    en: { title: 'My account', signIn: 'Sign in with your Google account to see your registrations and messages.', signedIn: 'Signed in as', signOut: 'Sign out', site: 'Back to the site', admin: 'Administration',
          events: 'My events', eventsNone: 'You have not registered for any event with this address.', seats: 'seat(s)', cancel: 'Cancel registration', sure: 'Yes, cancel it', keep: 'Keep it', cancelled: 'Cancelled', eventCancelled: 'This event was cancelled.',
          st: { confirmed: 'Confirmed', waitlist: 'On the waiting list', cancelled: 'Cancelled' },
          messages: 'My messages', messagesNone: 'You have not written to us with this address.', mst: { open: 'We received it', answered: 'We answered', solved: 'Closed' }, channel: { contact: 'Contact form', livechat: 'Live chat' },
          loading: 'Loading…', failed: 'This could not be loaded. Please try again in a moment.', expired: 'Your sign-in expired. Please sign in again.', busy: 'The server is busy. Please try again.' },
    ar: { title: 'حسابي', signIn: 'سجّل الدخول بحساب Google لرؤية تسجيلاتك ورسائلك.', signedIn: 'تم الدخول باسم', signOut: 'تسجيل الخروج', site: 'العودة إلى الموقع', admin: 'الإدارة',
          events: 'فعالياتي', eventsNone: 'لم تسجّل في أي فعالية بهذا العنوان.', seats: 'مقعد', cancel: 'إلغاء التسجيل', sure: 'نعم، ألغِه', keep: 'إبقاؤه', cancelled: 'ملغى', eventCancelled: 'أُلغيت هذه الفعالية.',
          st: { confirmed: 'مؤكد', waitlist: 'في قائمة الانتظار', cancelled: 'ملغى' },
          messages: 'رسائلي', messagesNone: 'لم تراسلنا بهذا العنوان.', mst: { open: 'استلمناها', answered: 'تم الرد', solved: 'مغلقة' }, channel: { contact: 'نموذج التواصل', livechat: 'الدردشة المباشرة' },
          loading: 'جارٍ التحميل…', failed: 'تعذّر التحميل. يرجى المحاولة بعد قليل.', expired: 'انتهت صلاحية الدخول. يرجى تسجيل الدخول مرة أخرى.', busy: 'الخادم مشغول. يرجى المحاولة مرة أخرى.' },
};
const pickLang = (config) => {
    const q = new URLSearchParams(location.search).get('l');
    const raw = String(q || config.lang || document.documentElement.getAttribute('lang') || (typeof navigator !== 'undefined' && navigator.language) || 'en').toLowerCase();
    return raw.indexOf('ar') === 0 ? 'ar' : 'en';
};
const when = (ms, tz, lang) => {
    try { return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en', { dateStyle: 'medium', timeStyle: 'short', timeZone: tz || undefined }).format(new Date(ms)); }
    catch (_) { return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms)); }
};

export function mountPortal(root, config, auth) {
    const lang = pickLang(config), t = T[lang];
    document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    const find = (id) => adminPlugins(config).find((p) => p.id === id);
    let disposed = false;
    const call = async (plugin, body) => {
        const r = await fetch(plugin.webAppUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, idToken: await auth.getToken() }) }).then((x) => x.json());
        if (r && r.code === 'auth') throw Object.assign(new Error(t.expired), { auth: true });
        if (!r || !r.ok) throw new Error(r && r.code === 'busy' ? t.busy : t.failed);
        return r;
    };
    const section = (title, id) => { const body = h('div', { class: 'portal-body' }, h('p', { class: 'text-muted small', text: t.loading })); return { box: h('section', { class: 'card card-body shadow-sm mb-3', id }, h('h2', { class: 'h5 mb-3', text: title }), body), body }; };

    function eventsSection(plugin) {
        const { box, body } = section(t.events, 'portal-events');
        const load = async () => {
            try {
                const r = await call(plugin, { action: 'myRegistrations' });
                if (disposed) return;
                if (!r.registrations.length) { body.replaceChildren(h('p', { class: 'text-muted mb-0', text: t.eventsNone })); return; }
                body.replaceChildren(...r.registrations.map((g) => {
                    const row = h('div', { class: 'portal-row border-top pt-3 mt-3' });
                    const status = g.status === 'cancelled' ? t.st.cancelled : g.eventCancelled ? t.eventCancelled : (t.st[g.status] || g.status);
                    const action = h('div', { class: 'mt-2' });
                    if (g.canCancel) {
                        const ask = () => {
                            const sure = h('button', { type: 'button', class: 'btn btn-danger btn-sm', text: t.sure, onclick: async () => {
                                sure.disabled = true;
                                try { await call(plugin, { action: 'myCancel', reg: g.id }); await load(); }
                                catch (e) { sure.disabled = false; action.querySelector('.portal-err')?.remove(); action.append(h('div', { class: 'text-danger small mt-1 portal-err', role: 'alert', text: e.message })); }          // the buttons stay: it can be tried again
                            } });
                            action.replaceChildren(sure, ' ', h('button', { type: 'button', class: 'btn btn-outline-secondary btn-sm', text: t.keep, onclick: () => action.replaceChildren(btn) }));
                        };
                        const btn = h('button', { type: 'button', class: 'btn btn-outline-danger btn-sm', text: t.cancel, onclick: ask });
                        action.append(btn);
                    }
                    row.append(h('div', { class: 'fw-semibold', dir: 'auto', text: g.title }),
                        h('div', { class: 'small text-muted', text: when(g.start, g.tz, lang) + (g.location ? ' · ' + g.location : '') }),
                        h('div', { class: 'small', text: `${status} · ${g.seats} ${t.seats}` }), action);
                    return row;
                }));
            } catch (e) { if (!disposed) body.replaceChildren(h('p', { class: 'text-danger small mb-0', text: e.message })); }
        };
        load();
        return box;
    }

    function messagesSection(plugin) {
        const { box, body } = section(t.messages, 'portal-messages');
        call(plugin, { action: 'myTickets' }).then((r) => {
            if (disposed) return;
            if (!r.tickets.length) { body.replaceChildren(h('p', { class: 'text-muted mb-0', text: t.messagesNone })); return; }
            body.replaceChildren(...r.tickets.map((k) => h('div', { class: 'portal-row border-top pt-3 mt-3' },
                h('div', { class: 'fw-semibold', dir: 'auto', text: k.subject || (t.channel[k.channel] || k.channel) }),
                h('div', { class: 'small text-muted', text: `${t.channel[k.channel] || k.channel} · ${when(k.updated || k.firstAt, '', lang)}` }),
                h('div', { class: 'small', text: t.mst[k.status] || k.status }),
                k.last ? h('div', { class: 'small text-muted mt-1', dir: 'auto', text: k.last }) : null)));
        }).catch((e) => { if (!disposed) body.replaceChildren(h('p', { class: 'text-danger small mb-0', text: e.message })); });
        return box;
    }

    function signedIn() {
        const email = (auth.email && auth.email()) || '';
        const secs = [];
        const ev = find('events'), hd = find('helpdesk');
        if (ev) secs.push(eventsSection(ev));
        if (hd) secs.push(messagesSection(hd));
        const adminLink = h('a', { class: 'btn btn-outline-secondary btn-sm', href: '../admin/', text: t.admin, hidden: '' });
        auth.getToken().then((tok) => isAdministrator(config, tok)).then((yes) => { if (yes && !disposed) adminLink.removeAttribute('hidden'); }).catch(() => {});
        root.replaceChildren(h('div', { class: 'container py-4', style: 'max-width:760px' },
            h('div', { class: 'd-flex flex-wrap align-items-center gap-2 mb-3' },
                h('h1', { class: 'h4 mb-0 me-auto', text: (config.title || t.title).replace(/\s—\sAdmin$/, '') + ' — ' + t.title }),
                h('a', { class: 'btn btn-outline-secondary btn-sm', href: '../', text: t.site }), adminLink,
                auth.signOut ? h('button', { type: 'button', class: 'btn btn-outline-secondary btn-sm', text: t.signOut, onclick: async () => { try { await auth.signOut(); } finally { signIn(); } } }) : null),
            email ? h('p', { class: 'text-muted small', text: `${t.signedIn} ${email}` }) : null,
            ...(secs.length ? secs : [h('p', { class: 'text-muted', text: t.eventsNone })])));
    }

    function signIn() {
        const holder = h('div', { class: 'd-flex flex-column align-items-center my-3' });
        root.replaceChildren(h('div', { class: 'card card-body shadow-sm mx-auto text-center adm-login' }, h('h5', { text: t.title }), h('p', { class: 'text-muted small', text: t.signIn }), holder));
        auth.signIn(holder).then(() => { if (!disposed) signedIn(); }).catch((e) => holder.replaceChildren(h('div', { class: 'text-danger small', text: e.message || String(e) })));
    }

    signIn();
    return () => { disposed = true; root.replaceChildren(); };
}
