/** settings.js — sender, provider, signup protection, access. */
import { h, toast } from './dom.js';
import { accessList } from '../../shared/access-list.js';
import { turnstileTestRow } from '../../shared/turnstile-test.js';

export async function settingsView(root, ctx) {
    const { api, info, boot } = ctx;
    const s = info.settings;
    const f = { siteName: s.siteName || '', fromName: s.fromName || '', fromEmail: s.fromEmail || '', replyTo: s.replyTo || '', address: s.address || '',
                provider: s.provider || 'gmail', apiKey: '', gmailReserve: s.gmailReserve, maxConfirmPerDay: s.maxConfirmPerDay, maxPer10min: s.maxPer10min,
                maxPerEmailPerHour: s.maxPerEmailPerHour, turnstile: !!s.turnstile, admins: (s.admins || []).join(', ') };

    const txt = (key, label, extra = {}, hint) => h('div', { class: 'mb-3' }, h('label', { class: 'form-label small', text: label }),
        extra.rows ? h('textarea', { class: 'form-control', rows: extra.rows, oninput: (e) => { f[key] = e.target.value; }, text: f[key] })
                   : h('input', { class: 'form-control', type: extra.type || 'text', placeholder: extra.placeholder || '', value: f[key], oninput: (e) => { f[key] = e.target.value; } }),
        hint ? h('div', { class: 'form-text', text: hint }) : null);
    const providerBox = h('div');
    const paintProvider = () => {
        providerBox.replaceChildren(f.provider === 'gmail'
            ? h('div', { class: 'alert alert-info small', text: `Sending with your Gmail: about ${info.gmailLeft} emails left today (about 100 a day on a personal account, about 1,500 on Google Workspace). Big campaigns continue automatically the next day. Good for small lists.` })
            : h('div', null,
                h('div', { class: 'alert alert-info small', text: f.provider === 'brevo'
                    ? 'Brevo: create a free account, verify your sender address, and paste an API key (SMTP & API → API keys). Free plans have a daily sending cap — check Brevo’s current limits.'
                    : 'Resend: create a free account, verify your sending domain, and paste an API key. Free plans have daily and monthly caps — check Resend’s current limits.' }),
                txt('fromEmail', 'Sender email (must be verified at the provider)', { type: 'email' }),
                txt('apiKey', 'API key', { type: 'password', placeholder: s.apiKeySet ? '•••••••• (saved — type a new one to replace)' : '' }, 'Stored in your own script’s private properties. Never shown again.'),
                h('button', { class: 'btn btn-sm btn-outline-secondary', text: 'Check the key', onclick: async () => {
                    try { await api({ action: 'saveSettings', settings: { provider: f.provider, apiKey: f.apiKey || undefined, fromEmail: f.fromEmail } }); const r = (await api({ action: 'checkProvider' })).result; toast(r.message, r.ok ? 'success' : 'warning'); } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); }
                } })));
    };

    root.replaceChildren(h('div', { class: 'row g-4' },
        h('div', { class: 'col-lg-7' }, h('div', { class: 'card card-body' },
            h('h5', { text: 'Sender' }),
            txt('siteName', 'Site name (shown in emails)'), txt('fromName', 'Sender name', { placeholder: f.siteName || 'Your site' }),
            txt('replyTo', 'Reply-to email (optional)', { type: 'email' }),
            txt('address', 'Postal address (strongly recommended — shown in every email footer)', { rows: 2 }, 'The US, Canada, the UK and the EU expect the sender\'s address or contact details in marketing email. Without one you will be warned before every send.'),
            h('hr'), h('h5', { text: 'How emails are sent' }),
            h('div', { class: 'mb-3' }, h('select', { class: 'form-select', onchange: (e) => { f.provider = e.target.value; paintProvider(); } },
                [['gmail', 'My Gmail (free, small lists)'], ['brevo', 'Brevo (my own account, large lists)'], ['resend', 'Resend (my own account, large lists)']].map(([v, l]) => h('option', { value: v, text: l, selected: v === f.provider })))),
            providerBox,
            txt('gmailReserve', 'Gmail emails kept free for confirmations and other plugins', { type: 'number' }),
            h('hr'), h('h5', { text: 'Signup protection' }),
            h('p', { class: 'small text-muted', text: 'Always on: double opt-in (confirmation email), hidden honeypot field, minimum fill time. Limits below stop bots from using your confirmation emails to spam strangers.' }),
            h('div', { class: 'row' }, h('div', { class: 'col' }, txt('maxConfirmPerDay', 'Confirmation emails per day', { type: 'number' })), h('div', { class: 'col' }, txt('maxPer10min', 'Signups per 10 min', { type: 'number' })), h('div', { class: 'col' }, txt('maxPerEmailPerHour', 'Per address per hour', { type: 'number' }))),
            h('div', { class: 'form-check form-switch mb-3' }, h('input', { class: 'form-check-input', type: 'checkbox', id: 'sjnst', checked: f.turnstile, onchange: (e) => { f.turnstile = e.target.checked; } }),
                h('label', { class: 'form-check-label', for: 'sjnst', text: 'Ask visitors to pass Cloudflare Turnstile' }),
                h('div', { class: 'form-text', text: boot.turnstile
                    ? (boot.turnstile.siteKey ? 'Uses the Turnstile keys saved in the builder (Settings → Keys). Publish again after changing this.' : 'Save your Turnstile keys in the builder first: Settings → Keys → Spam protection.')
                    : 'The Turnstile keys are saved in the builder (Settings → Keys → Spam protection) and shared by every plugin. Switch it on here; the key is sent from the builder. Strongly recommended for public signup forms.' })),
            turnstileTestRow({ h, api, toast }),
            info.owner ? [h('hr'), h('h5', { text: 'Access' }), accessList(f, 'admins', { label: 'Other Google accounts allowed to manage the newsletter', hint: 'Helpers can write and send campaigns but cannot change the provider, API key or this list.' })] : null,
            h('button', { class: 'btn btn-primary', text: 'Save settings', onclick: save }))),
        h('div', { class: 'col-lg-5' }, h('div', { class: 'card card-body' }, h('h5', { text: 'Your setup' }),
            h('p', { class: 'small text-muted mb-2', text: `Signed in as ${info.email} (${info.owner ? 'owner' : 'admin'}) · script v${info.version}` }),
            info.settings.siteUrl
                ? h('p', { class: 'small text-muted mb-2', text: `Confirmation and unsubscribe links open pages on ${info.settings.siteUrl} (newsletter/confirm.html). Publish your site once after installing so they exist.` })
                : h('div', { class: 'alert alert-warning small mb-2', text: 'Confirmation links currently open a Google page, which fails for people signed in to several Google accounts. Set your Site address (builder → Settings → SEO), publish, and open the newsletter from the builder once.' }),
            info.sheetUrl ? h('div', null, h('a', { href: info.sheetUrl, target: '_blank', rel: 'noopener', text: 'Subscribers spreadsheet' })) : null,
            h('p', { class: 'small text-muted mt-3 mb-0', text: 'Subscribers and campaigns live in your own Google Sheet. Removing the plugin from the builder does not delete them.' })))));
    paintProvider();

    async function save(e) {
        e.target.disabled = true;
        try {
            const patch = { siteName: f.siteName, fromName: f.fromName, replyTo: f.replyTo, address: f.address, gmailReserve: Number(f.gmailReserve),
                            maxConfirmPerDay: Number(f.maxConfirmPerDay), maxPer10min: Number(f.maxPer10min), maxPerEmailPerHour: Number(f.maxPerEmailPerHour) };
            if (info.owner) { patch.provider = f.provider; patch.fromEmail = f.fromEmail; if (f.apiKey) patch.apiKey = f.apiKey; patch.admins = f.admins.split(/[\s,;]+/).filter(Boolean); }
            patch.turnstile = f.turnstile;
            if (f.turnstile && boot.turnstile?.secret) patch.turnstileSecret = boot.turnstile.secret;      // the dashboard hands over the site's secret; the /admin/ page never has it
            if (f.turnstile && boot.turnstile && !boot.turnstile.siteKey) { toast('Save your Turnstile keys in the builder first (Settings → Keys).', 'warning'); e.target.disabled = false; return; }
            const r = await api({ action: 'saveSettings', settings: patch });
            Object.assign(info.settings, r.settings);
            boot.onSaveTurnstile?.(f.turnstile);
            toast('Settings saved', 'success');
            if (!boot.onSaveTurnstile && f.turnstile) toast('Turnstile is on in the back end, but your published pages show the box only after the builder knows: open this plugin from the builder (not from /admin/), save once, then publish.', 'warning');          // the /admin/ page cannot write the project's flag: only the builder can
        } catch (err) { if (err.name === 'AuthError') throw err; toast(err.message, 'danger'); } finally { e.target.disabled = false; }
    }
}
