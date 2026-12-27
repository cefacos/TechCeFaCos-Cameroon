/**
 * turnstile-test.js — the "Test the check" row of a plugin's settings page.
 *
 * It asks the plugin's own script (action `turnstileTest`) whether Cloudflare accepts the secret key that script has saved. The script posts the secret and a made-up token
 * to Cloudflare: a wrong secret is refused as such ('invalid-input-secret'), a good one only refuses the made-up token. So the answer is clear without any visitor, and the
 * secret never leaves the script.
 *
 * states: 'secret-ok' | 'bad-secret' | 'no-secret' | 'unreachable' | 'unknown'
 */

/** The words for one answer: { tone: 'ok' | 'bad' | 'info', text }. */
export function describeTurnstileTest(r = {}) {
    const off = r.on === false ? ' The check is switched off at the moment, so visitors are not asked.' : '';
    switch (r.state) {
        case 'secret-ok': return { tone: 'ok', text: 'Cloudflare accepts the secret key saved in this plugin.' + off };
        case 'bad-secret': return { tone: 'bad', text: 'Cloudflare says the secret key saved in this plugin is wrong. In the builder open Settings → Keys, paste the “Secret key” of your Turnstile widget (not the site key), then switch the check off, save, switch it on and save again.' };
        case 'no-secret': return { tone: 'info', text: 'This plugin has no secret key yet. Open this page from the builder, switch the check on and save: the builder sends the key from Settings → Keys.' };
        case 'unreachable': return { tone: 'info', text: 'Could not reach Cloudflare just now. Try again in a moment.' };
        default: return { tone: 'info', text: 'Cloudflare answered in a way this test does not know' + (r.codes && r.codes.length ? ` (${r.codes.join(', ')})` : '') + '. Try a real check on your page.' };
    }
}

/**
 * The row: a button and its answer. `h` is the plugin's own element helper, `api` its script call, `toast` its message helper.
 */
export function turnstileTestRow({ h, api, toast }) {
    const out = h('div', { class: 'form-text mt-1', role: 'status', 'aria-live': 'polite' });
    const btn = h('button', {
        type: 'button', class: 'btn btn-outline-secondary btn-sm', text: 'Test the check',
        onclick: async () => {
            btn.disabled = true; out.className = 'form-text mt-1'; out.textContent = 'Asking Cloudflare…';
            try {
                const d = describeTurnstileTest(await api({ action: 'turnstileTest' }));
                out.className = 'form-text mt-1 ' + ({ ok: 'text-success', bad: 'text-danger', info: 'text-muted' }[d.tone]);
                out.textContent = (d.tone === 'ok' ? '✓ ' : d.tone === 'bad' ? '✗ ' : '') + d.text;
            } catch (e) {
                if (e && e.name === 'AuthError') throw e;
                out.textContent = '';
                toast('The test could not run. The plugin’s script may need to be installed again to learn it.', 'danger');
            } finally { btn.disabled = false; }
        },
    });
    return h('div', { class: 'mb-3' }, btn, out,
        h('div', { class: 'form-text', text: 'Tests the secret key as it is saved in this plugin (save first if you just changed it). It asks Cloudflare directly; no visitor and no real booking or message is involved.' }));
}
