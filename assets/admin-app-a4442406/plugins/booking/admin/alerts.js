/**
 * alerts.js — "Booking alerts on this device" for the person signed in to the Booking admin. Only on the published /admin/ page (the site's own service worker shows the
 * notifications) and only when the owner linked the Push plugin. `offer`: a card that asks once; `button`: the switch that stays in the menu.
 */
import { h, toast } from '../../contact/admin/dom.js';
import { pushSupport, pushEndpoint, currentEndpoint } from '../src/push-device.js';

const MARK = 'sjbk-push-team', LATER = 'sjbk-push-later';
const store = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } }, set: (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (_) { /* private window */ } } };

export function deviceAlerts({ api, info, boot }) {
    const offer = h('div'), button = h('div', { class: 'px-2 pb-2' });
    if (!boot.pushKey || !info.push) return { offer, button, ready: Promise.resolve() };
    const page = location.href.split('#')[0].split('?')[0];
    const isOn = () => store.get(MARK) === info.email;          // another person signed in to the same browser starts from "off"

    async function change(on) {
        try {
            const endpoint = on ? await pushEndpoint(boot.pushKey) : await currentEndpoint();
            if (on && !endpoint) { toast('Notifications were not allowed. You can allow them in your browser’s site settings.', 'warning'); await paint(); return; }
            const r = endpoint ? await api({ action: 'pushTeam', on, endpoint, url: page }) : {};
            store.set(MARK, on ? info.email : '');
            if (on) toast(r.gets === 'none' ? 'Allowed, but no booking is yours yet: ask the owner to put your e-mail address on a specialist under Team & hours.' : r.gets === 'own' ? 'This device now gets alerts about your bookings.' : 'This device now gets alerts about every booking.', r.gets === 'none' ? 'warning' : 'success');
            await paint();
        } catch (e) { toast(e.name === 'AuthError' ? 'Your sign-in expired. Please sign in again.' : 'The alerts could not be changed. Please try again.', 'danger'); await paint(); }
    }

    async function paint() {
        const can = await pushSupport(boot.pushKey).catch(() => 'none'), on = isOn() && can === 'ready' && Notification.permission === 'granted';
        const switchBtn = (cls, text) => h('button', { type: 'button', class: 'btn btn-sm ' + cls, onclick: (e) => { e.currentTarget.disabled = true; change(!on); } }, h('i', { class: 'bi bi-bell' + (on ? '-fill' : '') + ' me-1' }), text);
        button.replaceChildren(...(can === 'ready' ? [switchBtn(on ? 'btn-outline-success' : 'btn-outline-secondary', on ? 'Alerts on (turn off)' : 'Turn on alerts')]
            : can === 'blocked' ? [h('div', { class: 'small text-muted', text: 'Alerts are blocked in this browser’s site settings.' })]
                : can === 'iphone' ? [h('div', { class: 'small text-muted', text: 'For alerts on this iPhone or iPad, add this page to your Home Screen and open it from there.' })] : []));
        const ask = can === 'ready' && !on && Notification.permission !== 'denied' && Date.now() > Number(store.get(LATER) || 0);
        offer.replaceChildren(...(ask ? [h('div', { class: 'alert alert-primary d-flex flex-wrap align-items-center gap-2', role: 'status' },
            h('span', { class: 'me-auto', text: 'Get a notification on this device when a booking is made, changed or cancelled?' }), switchBtn('btn-primary', 'Turn on alerts'),
            h('button', { type: 'button', class: 'btn btn-sm btn-link', text: 'Not now', onclick: () => { store.set(LATER, String(Date.now() + 30 * 864e5)); offer.replaceChildren(); } }))] : []));
        return on;
    }

    const ready = paint().then(async (on) => {
        // the browser may have given this device a new push address since the last visit: tell the script (it writes only when something changed)
        if (on) { const endpoint = await currentEndpoint(); if (endpoint) await api({ action: 'pushTeam', on: true, endpoint, url: page }); }
    }).catch(() => {});
    return { offer, button, ready };
}
