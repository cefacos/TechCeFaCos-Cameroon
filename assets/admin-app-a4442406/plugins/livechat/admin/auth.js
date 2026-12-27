/** auth.js — the builder's Google sign-in for the chat console (an ID token, e-mail scope only; the web app verifies it with Google). */
import { GOOGLE_CLIENT_ID } from '../../shared/google-client.js';
import { savedToken, saveToken, forgetToken } from '../../shared/google-session.js';

let gisPromise = null;
function loadGis() {
    if (window.google?.accounts?.id) return Promise.resolve();
    if (!gisPromise) gisPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.defer = true;
        s.onload = resolve; s.onerror = () => { gisPromise = null; reject(new Error('Google sign-in could not load. Check your connection.')); };
        document.head.append(s);
    });
    return gisPromise;
}

/** The `auth` object the console wants: Google's button in, the token kept in memory only. */
export function googleAuth(boot = {}) {
    let token = boot.devToken || '';
    return {
        async signIn(container) {
            if (token) return;
            const clientId = boot.googleClientId || GOOGLE_CLIENT_ID;
            if (!clientId || clientId.startsWith('PASTE_YOUR_')) throw new Error('No Google OAuth client ID is configured yet (plugins/shared/google-client.js).');
            token = savedToken(clientId);                                   // signed in a moment ago in this tab: no new sign-in
            if (token) return;
            await loadGis();
            await new Promise((resolve) => {
                window.google.accounts.id.initialize({ client_id: clientId, callback: (r) => { token = r.credential; saveToken(clientId, token); resolve(); }, auto_select: true });
                window.google.accounts.id.renderButton(container, { theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill' });
                try { window.google.accounts.id.prompt(); } catch (_) { /* the button is enough */ }
            });
        },
        getToken: () => token,
        invalidate() { token = ''; forgetToken(); },                        // the script refused this token: ask again instead of looping
        signOut() { token = ''; forgetToken(); try { window.google?.accounts?.id?.disableAutoSelect(); } catch (_) { /* nothing to undo */ } },
    };
}
