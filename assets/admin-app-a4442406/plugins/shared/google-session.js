/**
 * google-session.js — keeps the owner's Google sign-in for the admin windows between openings.
 * The sign-in is a Google ID token (valid about an hour; Google decides that). It is kept in this browser's local storage (never shared with other sites), so a new tab or a
 * restart needs no new sign-in while the token is good. It also has an IDLE limit: after IDLE_MS without any click or key press in the builder it is dropped, so an
 * unattended computer does not stay signed in. Activity renews the stored time, and the admin window renews the token itself shortly before it expires (auth-google.js),
 * so working in it never asks again. When a script refuses a token (another account, expired), it is forgotten at once so the sign-in button comes back instead of looping.
 */
const KEY = 'sjGoogleSession';
const MARGIN_MS = 5 * 60 * 1000;                     // a token with less than five minutes left is not worth reusing
export const IDLE_MS = 60 * 60 * 1000;               // signed out after this long without activity; raise it here to keep people signed in longer

/** When a Google ID token expires (ms since 1970), read from its payload; 0 when it cannot be read. The scripts check the token properly; this is only for reuse. */
export function tokenExpiry(token) {
    try { return Number(JSON.parse(atob(String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp) * 1000 || 0; } catch (_) { return 0; }
}

function read() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { return null; } }
function write(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (_) { /* works without it */ } }

export function savedToken(clientId) {
    const o = read();
    if (o && o.clientId === clientId && typeof o.token === 'string' && tokenExpiry(o.token) - Date.now() > MARGIN_MS && Date.now() - (o.active || 0) < IDLE_MS) return o.token;
    return '';
}

export function saveToken(clientId, token) { write({ clientId, token, active: Date.now() }); }

export function forgetToken() {
    try { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); } catch (_) { /* nothing to forget */ }
}

/** Marks "somebody is working" (at most every 30 seconds). Call from user events only. */
export function touchSession() {
    const o = read();
    if (o && Date.now() - (o.active || 0) > 30000) write({ ...o, active: Date.now() });
}

/** True while the stored sign-in has seen activity within the idle limit (the window renews the token only then). */
export function sessionActive() {
    const o = read();
    return !!(o && Date.now() - (o.active || 0) < IDLE_MS);
}

let watching = false;
/** Listens for clicks and key presses in the page so working in the builder keeps the sign-in alive. Safe to call many times. */
export function watchActivity() {
    if (watching || typeof document === 'undefined') return;
    watching = true;
    for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, touchSession, { capture: true, passive: true });
}
