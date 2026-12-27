/** api.js — talks to the owner's Apps Script web app. Admin calls carry the sign-in token (Google ID token in the dashboard, Firebase ID token on the /admin/ page). `getToken` may be async. */
import { forgetToken } from '../../shared/google-session.js';
export class AuthError extends Error { constructor() { super('Please sign in again.'); this.name = 'AuthError'; } }

/** `label` names the plugin in messages ("contact", "comments"). */
export function createApi(webAppUrl, getToken, label = 'contact') {
    return async function call(body) {
        let res;
        try {
            res = await fetch(webAppUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, idToken: await getToken() }) });
        } catch (_) { throw new Error('Could not reach your ' + label + ' script (…' + String(webAppUrl).slice(-14) + '). If you have just installed it, authorize it first: open the web app URL followed by ?setup=1 and click Allow. Otherwise check your connection and the URL in Plugins → ' + label.charAt(0).toUpperCase() + label.slice(1) + ' → Configure.'); }
        let data;
        try { data = await res.json(); } catch (_) { throw new Error('The ' + label + ' script returned an unexpected answer. Is it deployed as a web app (anyone can access)?'); }
        if (data && data.code === 'auth') { forgetToken(); throw new AuthError(); }
        if (!data || !data.ok) { const err = new Error(data && data.code === 'not-set-up' ? 'Run setup() once in the Apps Script editor first.' : 'The request failed' + (data && data.code ? ' (' + data.code + ')' : '') + '.'); err.code = data && data.code; throw err; }
        return data;
    };
}
