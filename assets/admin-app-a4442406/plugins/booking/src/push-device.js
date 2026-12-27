/**
 * push-device.js — this browser's permission and push address for booking notifications. Used by the booking page (a customer's reminder) and the Booking admin (a specialist's alerts).
 * It works only on the published site, whose own service worker (sw.js) shows the notifications. The browser's question is asked only from a click.
 * This is NOT the site's news list: the two marks below keep them apart (plugins/push/src/subscribe.js reads the first, the service worker the second).
 */
export const BOOKING_MARK = 'sj-push-booking';
const CACHE = 'sj-push', FLAG = '/__sj-booking-push';

const bytes = (key) => Uint8Array.from(atob(String(key).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const sameKey = (sub, key) => { const have = sub.options?.applicationServerKey; if (!have) return true; const a = new Uint8Array(have), b = bytes(key); return a.length === b.length && a.every((x, i) => x === b[i]); };

/** 'ready' | 'blocked' (refused earlier: only the browser's own settings can undo it) | 'iphone' (needs the site on the Home Screen first) | 'none' (not possible here). */
export async function pushSupport(key) {
    if (!key || !('serviceWorker' in navigator)) return 'none';
    const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
    const worker = reg && (reg.active || reg.waiting || reg.installing);
    if (!worker || !/\/sw\.js$/.test(String(worker.scriptURL).split('?')[0])) return 'none';          // the builder and its preview have no such worker
    if (!('PushManager' in window) || !('Notification' in window)) return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iphone' : 'none';
    return Notification.permission === 'denied' ? 'blocked' : 'ready';
}

/** Asks the browser (when it has not been asked) and returns this browser's push address, or '' when the person said no. Call it from a click. */
export async function pushEndpoint(key) {
    const answer = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (answer !== 'granted') return '';
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    // Marked BEFORE anything is saved: from here on the site's news list must not take this permission as a yes to news
    try { if (!sub && !localStorage.getItem('sj-push-news')) localStorage.setItem(BOOKING_MARK, '1'); } catch (_) { /* private window */ }
    if (sub && !sameKey(sub, key)) { await sub.unsubscribe(); sub = null; }          // made with a key the site no longer has: it would never receive anything
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
    await (await caches.open(CACHE)).put(FLAG, new Response('1'));                  // tells the service worker to ask the booking script when it is woken up
    return sub.endpoint;
}

/** The address of a browser that is already subscribed, without asking anything; '' otherwise. */
export async function currentEndpoint() {
    try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); return sub ? sub.endpoint : ''; } catch (_) { return ''; }
}
