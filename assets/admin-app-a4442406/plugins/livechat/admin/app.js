/**
 * app.js — the Live Chat admin as the other plugins' hosts mount it: mountAdmin(root, boot). The stand-alone /admin/ page passes the page's Firebase sign-in
 * as `boot.auth`; the dashboard modal (mount.js) passes the Google sign-in. The console itself is console.js, shared with the stand-alone package.
 */
import { mountConsole } from './console.js';

export function mountAdmin(root, boot) {
    return mountConsole(root, {
        url: boot.webAppUrl, auth: boot.auth, theme: boot.theme, turnstile: boot.turnstile, onSaveTurnstile: boot.onSaveTurnstile,
        confirm: boot.confirm, embed: boot.embed, title: boot.title || document.title,
    });
}
