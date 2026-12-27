/**
 * team_hash.js — lets the published /login page recognise a member of the site's team (an Editor or Admin of the Drive helper) without publishing their addresses:
 * the page holds only a short fingerprint of each address, made with the site's own id. Used by the exporter (to write them) and by login.js (to compare).
 * A fingerprint only ever sends somebody to the builder's join page, where the Drive helper does the real check, so it grants nothing.
 */
export async function teamHash(email, siteId) {
    const bytes = new TextEncoder().encode(`sitastic-team|${String(siteId || '')}|${String(email || '').trim().toLowerCase()}`);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest)).slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}
