/**
 * turnstile-sync.js — keeps a plugin's script in step with the builder after a reinstall.
 *
 * The secret key lives only in the builder (Settings → Keys); it is sent to a plugin's script when the owner saves the plugin's settings with the check on.
 * A reinstall gives the script fresh, empty settings, so the check silently stopped working until the owner switched it on and saved again in every plugin.
 * When the owner opens a plugin from the builder, and the builder says the check is ON but the script has no secret, this sends it again (nothing else changes).
 *
 * Returns true when it sent the key. Never throws except for a sign-in problem (the plugin's own sign-in flow deals with that).
 */
export async function syncTurnstileSecret({ api, info, boot, extra = {} }) {
    const t = boot && boot.turnstile;
    if (!info || !info.owner || !t || !t.enabled || !t.secret || !t.siteKey) return false;
    const s = info.settings || {};
    if (s.turnstileSecretSet || s.hasTurnstileSecret) return false;
    try {
        await api({ action: 'saveSettings', settings: { turnstile: true, turnstileSecret: t.secret, ...extra } });
        s.turnstile = true; s.turnstileSecretSet = true; s.hasTurnstileSecret = true;
        return true;
    } catch (e) {
        if (e && (e.name === 'AuthError')) throw e;
        return false;
    }
}
