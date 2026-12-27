/** settings.js — recipients, auto-reply, spam protection, access. */
import { h, toast } from './dom.js';
import { accessList } from '../../shared/access-list.js';
import { turnstileTestRow } from '../../shared/turnstile-test.js';

export async function settingsView(root, ctx) {
    const { api, info, boot } = ctx;
    const s = info.settings;
    const f = { siteName: s.siteName || '', recipients: (s.recipients || []).join(', '), notify: s.notify !== false,
                arEnabled: !!s.autoReply?.enabled, arSubject: s.autoReply?.subject || '', arBody: s.autoReply?.body || '',
                turnstile: !!s.turnstile, maxPer10min: s.maxPer10min, maxPerEmailPerHour: s.maxPerEmailPerHour,
                admins: (s.admins || []).join(', '), firebaseApiKey: s.firebaseApiKey || '' };

    const txt = (key, label, extra = {}, hint) => h('div', { class: 'mb-3' }, h('label', { class: 'form-label small', text: label }),
        extra.rows ? h('textarea', { class: 'form-control', rows: extra.rows, oninput: (e) => { f[key] = e.target.value; }, text: f[key] })
                   : h('input', { class: 'form-control', type: extra.type || 'text', placeholder: extra.placeholder || '', value: f[key], oninput: (e) => { f[key] = e.target.value; } }),
        hint ? h('div', { class: 'form-text', text: hint }) : null);
    const chk = (key, label, hint) => h('div', { class: 'form-check form-switch mb-3' }, h('input', { class: 'form-check-input', type: 'checkbox', id: 'sjc-' + key, checked: !!f[key], onchange: (e) => { f[key] = e.target.checked; } }),
        h('label', { class: 'form-check-label', for: 'sjc-' + key, text: label }), hint ? h('div', { class: 'form-text', text: hint }) : null);
    const list = (str) => str.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

    root.replaceChildren(h('div', { class: 'sjc-settings' }, h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary mb-3', onclick: () => ctx.go && ctx.go('inbox') }, h('i', { class: 'bi bi-arrow-left me-1' }), 'Back to messages'), h('div', { class: 'row g-4' },
        h('div', { class: 'col-lg-7' }, h('div', { class: 'card card-body' },
            h('h5', { text: 'Email notifications' }),
            txt('siteName', 'Site name (used in email subjects)'),
            chk('notify', 'Email me every new message', 'The email contains the whole message, and replying to it answers the sender.'),
            txt('recipients', 'Send to', { placeholder: 'me@example.com, team@example.com' }, `Up to 5 addresses. Empty = ${info.email}.`),
            h('hr'), h('h5', { text: 'Auto-reply to the sender' }),
            chk('arEnabled', 'Send visitors a receipt', 'Uses your Gmail sending quota (about 100 a day on a personal account).'),
            txt('arSubject', 'Subject (optional)', { placeholder: 'We received your message' }),
            txt('arBody', 'Message (optional)', { rows: 4 }, 'You can use {name}, {subject} and {message}. Empty = a short default in the visitor’s language. The receipt goes to whatever address was typed, so {message} would let a stranger send their own text to someone else from your account.'),
            h('hr'), h('h5', { text: 'Spam protection' }),
            h('p', { class: 'small text-muted', text: 'Always on: hidden honeypot field, minimum fill time, link-heavy messages are filed as spam, and the limits below.' }),
            h('div', { class: 'row' }, h('div', { class: 'col' }, txt('maxPer10min', 'Max messages per 10 min (all visitors)', { type: 'number' })), h('div', { class: 'col' }, txt('maxPerEmailPerHour', 'Max per sender address per hour', { type: 'number' }))),
            chk('turnstile', 'Ask visitors to pass Cloudflare Turnstile', boot.turnstile
                ? (boot.turnstile.siteKey ? 'Uses the Turnstile keys saved in the builder (Settings → Keys). Publish again after changing this.' : 'Save your Turnstile keys in the builder first: Settings → Keys → Spam protection.')
                : 'The Turnstile keys are saved in the builder (Settings → Keys → Spam protection) and shared by every plugin. Switch it on here; the key is sent from the builder.'),
            turnstileTestRow({ h, api, toast }),
            info.owner ? [h('hr'), h('h5', { text: 'Access' }), accessList(f, 'admins', { label: 'Other Google accounts allowed to read messages', hint: 'Only you (the owner) can change this list.' }),
                txt('firebaseApiKey', 'Firebase web API key (for the stand-alone /admin/ page)', { placeholder: 'AIza…' }, 'Lets your site’s /admin/ page sign in. When the Admin page is set up, the installer writes the key into the script, so this can stay empty; fill it only to use another Firebase project. From Project settings → Your apps → Web app → apiKey (public by design).')] : null,
            h('div', { class: 'd-flex gap-2' },
                h('button', { class: 'btn btn-primary', text: 'Save settings', onclick: save }),
                h('button', { class: 'btn btn-outline-secondary', text: 'Send me a test email', onclick: async () => {
                    try { const r = await api({ action: 'test' }); toast(r.ok ? 'Test email sent to ' + info.email : 'Email quota reached or email is disabled', r.ok ? 'success' : 'warning'); }
                    catch (err) { if (err.name === 'AuthError') { ctx.expired?.(); return; } toast(err.message, 'danger'); }
                } })))),
        h('div', { class: 'col-lg-5' }, h('div', { class: 'card card-body' }, h('h5', { text: 'Your setup' }),
            h('p', { class: 'small text-muted mb-2', text: `Signed in as ${info.email} (${info.owner ? 'owner' : 'admin'}) · script v${info.version}` }),
            h('p', { class: 'small text-muted mb-1', text: 'You do not need these for daily use; the messages are read here. They are your backup and Google’s own charts.' }),
            info.formUrl ? h('div', null, h('a', { href: info.formUrl, target: '_blank', rel: 'noopener', text: 'Google Form' })) : null,
            info.responsesUrl ? h('div', null, h('a', { href: info.responsesUrl, target: '_blank', rel: 'noopener', text: 'Form responses & charts' })) : null,
            info.sheetUrl ? h('div', null, h('a', { href: info.sheetUrl, target: '_blank', rel: 'noopener', text: 'Responses spreadsheet' })) : null,
            h('p', { class: 'small text-muted mt-3 mb-0', text: 'Messages live in your own Google Form. Deleting the plugin from the builder does not delete them.' }))))));

    /** What the script would silently drop or ignore is said before saving. Returns the problem, or ''. */
    function problem() {
        const email = /^[^\s@,;<>()"]+@[^\s@,;<>()"?&/]+\.[^\s@,;<>()"?&/.]{2,}$/;
        const to = list(f.recipients), bad = to.find((x) => !email.test(x));
        if (bad) return `“${bad}” is not an email address (Send to).`;
        if (to.length > 5) return 'Send to takes up to 5 addresses.';
        if (info.owner && list(f.admins).length > 5) return 'Up to 5 other accounts can read messages.';
        if (info.owner && f.firebaseApiKey.trim() && !/^AIza[\w-]{30,45}$/.test(f.firebaseApiKey.trim())) return 'That is not a Firebase web API key (it starts with “AIza”).';
        if (f.turnstile && !boot.turnstile?.secret && !s.turnstileSecretSet) return 'There is no Turnstile secret key to check visitors with. Open this page from the builder after saving your keys (Settings → Keys).';
        return '';
    }

    async function save(e) {
        const wrong = problem();
        if (wrong) { toast(wrong, 'warning'); return; }
        e.target.disabled = true;
        try {
            const patch = { siteName: f.siteName, recipients: list(f.recipients), notify: f.notify,
                            autoReply: { enabled: f.arEnabled, subject: f.arSubject, body: f.arBody },
                            maxPer10min: f.maxPer10min, maxPerEmailPerHour: f.maxPerEmailPerHour };            // an emptied box keeps the saved number
            patch.turnstile = f.turnstile;
            if (f.turnstile && boot.turnstile?.secret) patch.turnstileSecret = boot.turnstile.secret;      // the dashboard hands over the site's secret; the /admin/ page never has it
            if (f.turnstile && boot.turnstile && !boot.turnstile.siteKey) { toast('Save your Turnstile keys in the builder first (Settings → Keys).', 'warning'); e.target.disabled = false; return; }
            if (info.owner) { patch.admins = list(f.admins); patch.firebaseApiKey = f.firebaseApiKey.trim(); }
            const r = await api({ action: 'saveSettings', settings: patch });
            Object.assign(info.settings, r.settings);
            boot.onSaveTurnstile?.(f.turnstile);
            toast('Settings saved', 'success');
            if (!boot.onSaveTurnstile && f.turnstile) toast('Turnstile is on in the back end, but your published pages show the box only after the builder knows: open this plugin from the builder (not from /admin/), save once, then publish.', 'warning');          // the /admin/ page cannot write the project's flag: only the builder can
        } catch (err) { if (err.name === 'AuthError') { ctx.expired?.(); return; } toast(err.message, 'danger'); } finally { e.target.disabled = false; }
    }
}
