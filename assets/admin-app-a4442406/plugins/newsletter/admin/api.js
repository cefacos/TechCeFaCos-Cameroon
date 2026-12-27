/** api.js — talks to the owner's Apps Script web app. Admin calls carry the sign-in token (Google ID token in the dashboard, Firebase ID token on /admin/); `getToken` may be async. */
import { forgetToken } from '../../shared/google-session.js';
export class AuthError extends Error { constructor() { super('Please sign in again.'); this.name = 'AuthError'; } }

export function createApi(webAppUrl, getToken) {
    return async function call(body) {
        let res;
        try {
            res = await fetch(webAppUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, idToken: await getToken() }) });
        } catch (_) { throw new Error('Could not reach your newsletter script. Check your connection and the web app URL.'); }
        let data;
        try { data = await res.json(); } catch (_) { throw new Error('The newsletter script returned an unexpected answer. Is it deployed as a web app (anyone can access)?'); }
        if (data && data.code === 'auth') { forgetToken(); throw new AuthError(); }
        if (!data || !data.ok) throw Object.assign(new Error(data && data.code === 'not-set-up' ? 'Run setup() once in the Apps Script editor first.' : 'The request failed' + (data && data.code ? ' (' + data.code + ')' : '') + '.'), { code: data && data.code });
        return data;
    };
}
