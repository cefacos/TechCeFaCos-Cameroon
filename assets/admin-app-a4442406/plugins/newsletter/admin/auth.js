/** auth.js — Google sign-in (ID token, email scope only) for the Inbox modal. */
import { GOOGLE_CLIENT_ID } from './config.js';
import { savedToken, saveToken } from '../../shared/google-session.js';

let gisPromise = null;
function loadGis() {
    if (window.google?.accounts?.id) return Promise.resolve();
    if (!gisPromise) gisPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.defer = true;
        s.onload = resolve; s.onerror = () => { gisPromise = null; s.remove(); reject(new Error('Google sign-in could not load. Check your connection.')); };          // a failed load is not remembered: the next attempt asks again
        document.head.append(s);
    });
    return gisPromise;
}

/**
 * Renders Google's "Sign in" button into `container` and resolves with an ID token.
 * `boot.devToken` (local testing only) skips Google entirely.
 */
export async function signIn(container, boot) {
    if (boot.devToken) return boot.devToken;
    const clientId = boot.googleClientId || GOOGLE_CLIENT_ID;
    if (!clientId || clientId.startsWith('PASTE_YOUR_')) throw new Error('No Google OAuth client ID is configured yet (plugins/contact/admin/config.js).');
    const kept = savedToken(clientId);                         // signed in a moment ago in this tab: no new sign-in
    if (kept) return kept;
    await loadGis();
    return new Promise((resolve) => {
        window.google.accounts.id.initialize({ client_id: clientId, callback: (r) => { saveToken(clientId, r.credential); resolve(r.credential); }, auto_select: true });
        window.google.accounts.id.renderButton(container, { theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill' });
        try { window.google.accounts.id.prompt(); } catch (_) { /* the button is enough */ }          // signs in without a click when Google already knows this account
    });
}

/** The email inside a Google ID token (display only — the server verifies the token itself). */
export function emailFromToken(tok) {
    try { return JSON.parse(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || ''; } catch (_) { return ''; }
}
