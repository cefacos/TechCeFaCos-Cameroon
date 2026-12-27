/** settings.js — moderation mode, alerts, spam protection, access, article reactions. */
import { h, toast } from '../../contact/admin/dom.js';
import { accessList } from '../../shared/access-list.js';
import { turnstileTestRow } from '../../shared/turnstile-test.js';

export async function settingsView(root, ctx) {
    const { api, info, boot } = ctx;
    const s = info.settings;
    const f = { siteName: s.siteName || '', moderation: s.moderation || 'links', notify: s.notify !== false, recipients: (s.recipients || []).join(', '),
                turnstile: !!s.turnstile, recaptcha: !!s.recaptcha, admins: (s.admins || []).join(', '), firebaseApiKey: s.firebaseApiKey || '', article: '', articleOn: false };

    const txt = (key, label, extra = {}, hint) => h('div', { class: 'mb-3' }, h('label', { class: 'form-label small', text: label }),
        h('input', { class: 'form-control', type: extra.type || 'text', placeholder: extra.placeholder || '', value: f[key], oninput: (e) => { f[key] = e.target.value; } }),
        hint ? h('div', { class: 'form-text', text: hint }) : null);
    const chk = (key, label, hint, disabled) => h('div', { class: 'form-check form-switch mb-3' }, h('input', { class: 'form-check-input', type: 'checkbox', id: 'sjcm-' + key, checked: !!f[key] && !disabled, disabled: disabled ? true : null, onchange: (e) => { f[key] = e.target.checked; } }),
        h('label', { class: 'form-check-label', for: 'sjcm-' + key, text: label }), hint ? h('div', { class: 'form-text', text: hint }) : null);
    const list = (str) => str.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
    /** The dashboard knows whether the keys are filled in; the stand-alone /admin/ page does not (the keys stay in the builder). */
    function protectionHint(p, name) {
        if (!p) return `The ${name} keys are saved in the builder (Settings → Keys → Spam protection) and shared by every plugin. Switch it on here; the key is sent from the builder.`;
        return p.siteKey ? `Uses the ${name} keys saved in the builder (Settings → Keys).` : `Fill in the ${name} keys in the builder first: Settings → Keys → Spam protection. This switch stays off until then.`;
    }
    const MODES = [['links', 'Hold comments that contain a link (recommended)'], ['all', 'Hold every comment until I approve it'], ['off', 'Publish everything at once (obvious spam is still hidden)']];

    root.replaceChildren(h('div', { class: 'sjc-settings' },
        h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary mb-3', onclick: () => ctx.go('moderation') }, h('i', { class: 'bi bi-arrow-left me-1' }), 'Back to comments'),
        h('div', { class: 'row g-4' }, h('div', { class: 'col-lg-7' }, h('div', { class: 'card card-body' },
            h('h5', { text: 'Moderation' }),
            h('div', { class: 'mb-3' }, ...MODES.map(([v, label]) => h('div', { class: 'form-check' },
                h('input', { class: 'form-check-input', type: 'radio', name: 'sjcm-mode', id: 'sjcm-m-' + v, checked: f.moderation === v, onchange: () => { f.moderation = v; } }),
                h('label', { class: 'form-check-label', for: 'sjcm-m-' + v, text: label })))),
            h('hr'), h('h5', { text: 'Email alerts' }),
            txt('siteName', 'Site name (used in email subjects)'),
            chk('notify', 'Email me about every new comment', 'Comments waiting for approval are marked in the subject. Spam is not mailed.'),
            txt('recipients', 'Send to', { placeholder: 'me@example.com, team@example.com' }, `Up to 5 addresses. Empty = ${info.email}.`),
            h('hr'), h('h5', { text: 'Spam protection' }),
            h('div', { class: 'alert alert-warning small' }, h('strong', { text: 'Please turn one of these on. ' }),
                'Without a robot check, bots can post hundreds of comments a day and your moderation queue fills with spam. The built-in checks below catch the clumsy ones; a real check stops the rest. They are free.'),
            h('p', { class: 'small text-muted', text: 'Always on: hidden honeypot field, minimum fill time, a limit per article per minute, and a content check (a pile of links or keyboard mashing is hidden).' }),
            chk('turnstile', 'Cloudflare Turnstile (recommended)', protectionHint(boot.turnstile, 'Turnstile'), !!boot.turnstile && !boot.turnstile.siteKey),
            turnstileTestRow({ h, api, toast }),
            chk('recaptcha', 'Google reCAPTCHA', protectionHint(boot.recaptcha, 'reCAPTCHA'), !!boot.recaptcha && !boot.recaptcha.siteKey),
            h('div', { class: 'form-text mb-3', text: 'Use one of the two. Publish again after changing this.' }),
            info.owner ? [h('hr'), h('h5', { text: 'Access' }), accessList(f, 'admins', { label: 'Other Google accounts allowed to moderate', hint: 'Only you (the owner) can change this list.' }),
                txt('firebaseApiKey', 'Firebase web API key (for the stand-alone /admin/ page)', { placeholder: 'AIza…' }, 'Lets your site’s /admin/ page sign in. When the Admin page is set up, the installer writes the key into the script, so this can stay empty; fill it only to use another Firebase project.')] : null,
            h('div', { class: 'd-flex gap-2' }, h('button', { class: 'btn btn-primary', text: 'Save settings', onclick: save }),
                h('button', { class: 'btn btn-outline-secondary', text: 'Send me a test email', onclick: async () => { try { const r = await api({ action: 'test' }); toast('Test email sent to ' + info.email, 'success'); void r; } catch (e) { if (e.name === 'AuthError') { ctx.expired?.(); return; } toast('Email quota reached or email is disabled', 'warning'); } } })))),
        h('div', { class: 'col-lg-5' }, h('div', { class: 'card card-body' }, h('h5', { text: 'Your setup' }),
            h('p', { class: 'small text-muted', text: 'Reactions and comments are switched on or off for each article in the builder: the article’s settings → Comments and Reactions.' }),
            h('p', { class: 'small text-muted mb-0', text: `Signed in as ${info.email} (${info.owner ? 'owner' : 'admin'}) · script v${info.version}. Comments live in a Google Sheet on your own account.` }), info.sheetUrl ? h('div', { class: 'mt-2' }, h('a', { href: info.sheetUrl, target: '_blank', rel: 'noopener', text: 'Open the spreadsheet' })) : null)))));

    /** What the script would silently drop is said before saving. Returns the problem, or ''. */
    function problem() {
        const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
        const to = list(f.recipients), bad = to.find((x) => !email.test(x));
        if (bad) return `“${bad}” is not an email address (Send to).`;
        if (to.length > 5) return 'Send to takes up to 5 addresses.';
        if (info.owner && f.firebaseApiKey.trim() && !/^AIza[\w-]{30,45}$/.test(f.firebaseApiKey.trim())) return 'That is not a Firebase web API key (it starts with “AIza”).';
        if (f.turnstile && !boot.turnstile?.secret && !s.turnstileSecretSet) return 'There is no Turnstile secret key to check visitors with. Open this page from the builder after saving your keys (Settings → Keys).';
        if (f.recaptcha && !boot.recaptcha?.secret && !s.recaptchaSecretSet) return 'There is no reCAPTCHA secret key to check visitors with. Open this page from the builder after saving your keys (Settings → Keys).';
        return '';
    }

    async function save(e) {
        const wrong = problem();
        if (wrong) { toast(wrong, 'warning'); return; }
        e.target.disabled = true;
        try {
            const patch = { siteName: f.siteName, moderation: f.moderation, notify: f.notify, recipients: list(f.recipients), turnstile: f.turnstile, recaptcha: f.recaptcha };
            // The dashboard hands over the site's secret keys when a check is switched on; the /admin/ page never has them and only flips the switch.
            if (f.turnstile && boot.turnstile?.secret) patch.turnstileSecret = boot.turnstile.secret;
            if (f.recaptcha && boot.recaptcha?.secret) patch.recaptchaSecret = boot.recaptcha.secret;
            if (info.owner) { patch.admins = list(f.admins); patch.firebaseApiKey = f.firebaseApiKey.trim(); }
            const r = await api({ action: 'saveSettings', settings: patch });
            Object.assign(info.settings, r.settings);
            boot.onSaveProtection?.({ turnstile: f.turnstile, recaptcha: f.recaptcha });
            toast('Settings saved', 'success');
        } catch (err) { if (err.name === 'AuthError') { ctx.expired?.(); return; } toast(err.message, 'danger'); } finally { e.target.disabled = false; }
    }
}
