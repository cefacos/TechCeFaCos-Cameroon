/**
 * app.js — the Booking admin: sign-in → folders (Bookings, Team & hours, Services, Reports, Settings). Mounted into a modal inside the builder dashboard (mount.js)
 * and into the Booking card of the stand-alone /admin/ page (plugins/admin/shell.js, which hands over `boot.auth`). Staff accounts see the booking folders only.
 */
import { h, toast } from '../../contact/admin/dom.js';
import { createApi, AuthError } from '../../contact/admin/api.js';
import { signIn, emailFromToken } from '../../contact/admin/auth.js';
import { bookingsView, FOLDERS } from './bookings.js';
import { teamView } from './team.js';
import { servicesView } from './services.js';
import { reportsView } from './reports.js';
import { settingsView } from './settings.js';
import { customersView } from './customers.js';
import { pagesView } from './pages.js';
import { specialistView } from './specialist.js';
import { customerView } from './customer.js';
import { calendarView } from './calendar.js';
import { deviceAlerts } from './alerts.js';
import { syncTurnstileSecret } from '../../shared/turnstile-sync.js';

const PAGES = [
    { id: 'pages', label: 'Pages', icon: 'file-earmark-text', view: pagesView, builderOnly: true },          // the site's pages live in the builder
    { id: 'customers', label: 'Customers', icon: 'person-lines-fill', view: customersView },
    { id: 'team', label: 'Team & hours', icon: 'people', view: teamView },
    { id: 'services', label: 'Services', icon: 'tags', view: servicesView },
    { id: 'reports', label: 'Reports', icon: 'bar-chart', view: reportsView },
    { id: 'settings', label: 'Settings', icon: 'gear', view: settingsView },
];

export function mountAdmin(root, boot) {
    let token = '';
    let disposed = false;
    const api = createApi(boot.webAppUrl, () => (boot.auth && boot.auth.getToken ? boot.auth.getToken() : token), 'booking');

    function loginScreen(msg) {
        const holder = h('div', { class: 'd-flex justify-content-center my-3' });
        root.replaceChildren(h('div', { class: 'card card-body shadow-sm mx-auto text-center', style: { maxWidth: '420px' } },
            h('h5', { text: 'Booking' }),
            h('p', { class: 'text-muted small', text: 'Sign in with the Google account that owns the booking script (or one you added as an admin).' }),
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
            if (disposed) return;          // the panel was closed during that step: nothing may be mounted over the next one
            shell(info);
        } catch (e) {
            if (disposed) return;
            if (e.name === 'AuthError') { token = ''; loginScreen('That account is not allowed to open the booking admin, or the sign-in expired. Try again.'); return; }
            root.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }), h('button', { class: 'btn btn-outline-secondary', text: 'Try again', onclick: start }));
        }
    }

    /** The builder (dashboard window only) hands over the owner's e-mail words; they are sent to the script when they differ from what it has. */
    async function syncMailWords(info) {
        const want = boot.mailWords;
        if (!want || info.role !== 'owner') return;
        const stable = (o) => JSON.stringify(Object.keys(o || {}).sort().map((l) => [l, Object.keys(o[l]).sort().map((k) => [k, o[l][k]])]));
        if (stable(want) === stable((info.settings || {}).mailTexts)) return;
        try {
            const r = await api({ action: 'saveSettings', settings: { mailTexts: want } });
            info.settings = r.settings || info.settings;
            toast('Your e-mail words were sent to your booking script.', 'success');
        } catch (e) { if (e.name !== 'AuthError') toast('The e-mail words could not be sent yet. Open this admin again to retry.', 'warning'); }
    }

    function shell(info) {
        const owner = info.role === 'owner';
        syncMailWords(info);
        const content = h('div', { class: 'sjbk-pane' });
        const nav = h('nav', { class: 'sjc-folders', 'aria-label': 'Booking' });
        const ctx = { api, info, boot, owner, counts: info.counts || {}, repaintNav: () => paintNav() };
        const alerts = deviceAlerts({ api, info, boot });          // browser notifications for the person signed in
        let current = { kind: 'folder', id: info.counts && info.counts.pending ? 'pending' : 'upcoming' };
        if (owner && boot.resume) current = { kind: 'page', id: 'services' };          // asked for from the Booking block

        // a customer's page, from any name; Back returns to where the name was clicked (a booking stays selected)
        ctx.openCustomer = owner ? (who, selected) => go('customer', { who, back: { ...current, selected } }) : null;
        ctx.openSpecialist = owner ? (who) => go('specialist', { who: { id: who.id || '', name: who.name }, back: { ...current } }) : null;
        ctx.bookFor = (person) => { ctx.newFor = person; go('folder', 'upcoming'); };
        const go = async (kind, id, selected) => {
            current = { kind, id };
            paintNav();
            content.replaceChildren(h('p', { class: 'text-muted p-3', text: 'Loading…' }));
            try {
                if (kind === 'view') await calendarView(content, ctx);
                else if (kind === 'folder') { const newFor = ctx.newFor; ctx.newFor = null; await bookingsView(content, { ...ctx, newFor, selected, filter: id, setFilter: (f) => go('folder', f) }); }
                else if (kind === 'customer') await customerView(content, ctx, id.who, () => go(id.back.kind, id.back.id, id.back.selected));
                else if (kind === 'specialist') await specialistView(content, ctx, id.who, () => go(id.back.kind, id.back.id, id.back.selected));
                else await PAGES.find((p) => p.id === id).view(content, ctx);
            } catch (e) {
                if (e instanceof AuthError || e.name === 'AuthError') { token = ''; loginScreen('Your sign-in expired. Please sign in again.'); return; }
                content.replaceChildren(h('div', { class: 'alert alert-danger m-3', text: e.message }));
            }
        };
        function paintNav() {
            const c = ctx.counts;
            nav.replaceChildren(...[
                h('div', { class: 'sjc-folders-head', text: 'Bookings' }),
                ...FOLDERS.map(([key, text, ic]) => {
                    const n = key === 'all' ? c.total : c[key];
                    return h('button', { type: 'button', 'data-folder': key === 'pending' ? 'new' : key, class: 'sjc-folder' + (current.kind === 'folder' && current.id === key ? ' active' : ''), onclick: () => go('folder', key) },
                        h('i', { class: 'bi bi-' + ic }), h('span', { class: 'sjc-folder-name', text }), n ? h('span', { class: 'sjc-count' + (key === 'pending' ? ' sjc-count-new' : ''), text: String(n) }) : null);
                }),
                h('button', { type: 'button', class: 'sjc-folder' + (current.kind === 'view' && current.id === 'week' ? ' active' : ''), onclick: () => go('view', 'week') }, h('i', { class: 'bi bi-calendar-week' }), h('span', { class: 'sjc-folder-name', text: 'Week' })),
                ...(owner ? [h('div', { class: 'sjc-folders-head mt-2', text: 'Manage' }), ...PAGES.filter((p) => !p.builderOnly || boot.pages).map((p) => h('button', { type: 'button', class: 'sjc-folder' + ((current.kind === 'page' && current.id === p.id) || (current.kind === 'customer' && p.id === 'customers') || (current.kind === 'specialist' && p.id === 'team') ? ' active' : ''), onclick: () => go('page', p.id) },
                    h('i', { class: 'bi bi-' + p.icon }), h('span', { class: 'sjc-folder-name', text: p.label })))] : []),
                h('div', { class: 'sjc-folders-spacer' }),
                info.counts && info.counts.unsynced ? h('div', { class: 'sjbk-warn small', text: `${info.counts.unsynced} booking(s) are not in the calendar yet; they are retried every 10 minutes.` }) : null,
                alerts.button,
                h('div', { class: 'sjc-folders-foot small text-muted', text: (info.email || emailFromToken(token)) + (owner ? '' : ' · staff') })].filter(Boolean));
        }
        info.email = info.email || emailFromToken(token);
        root.replaceChildren(alerts.offer, h('div', { class: 'sjbk-shell' }, nav, content));
        go(current.kind, current.id);
    }

    loginScreen();
    return () => { disposed = true; };
}
