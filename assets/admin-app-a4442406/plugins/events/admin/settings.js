/** settings.js — e-mails, reminders, seat limits, spam protection, access. */
import { h, toast } from './dom.js';
import { accessList } from '../../shared/access-list.js';
import { turnstileTestRow } from '../../shared/turnstile-test.js';

const list = (str) => str.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

export async function settingsView(root, ctx) {
    const { api, info, boot } = ctx;
    const s = info.settings;
    const f = { siteName: s.siteName || '', notify: s.notify !== false, notifyEmails: (s.notifyEmails || []).join(', '), confirmEmail: s.confirmEmail !== false, verifyEmail: s.verifyEmail !== false, reminderHours: s.reminderHours, maxSeatsPerRegistration: s.maxSeatsPerRegistration,
                turnstile: !!s.turnstile, maxPer10min: s.maxPer10min, maxPerEmailPerHour: s.maxPerEmailPerHour, admins: (s.admins || []).join(', '), firebaseApiKey: s.firebaseApiKey || '' };
    const txt = (key, label, extra = {}, hint) => h('div', { class: 'mb-3' }, h('label', { class: 'form-label small', for: 'sje-s-' + key, text: label }),
        h('input', { id: 'sje-s-' + key, class: 'form-control', type: extra.type || 'text', placeholder: extra.placeholder || '', value: f[key], oninput: (e) => { f[key] = e.target.value; } }), hint ? h('div', { class: 'form-text', text: hint }) : null);
    const chk = (key, label, hint) => h('div', { class: 'form-check form-switch mb-3' }, h('input', { class: 'form-check-input', type: 'checkbox', id: 'sje-s-' + key, checked: !!f[key], onchange: (e) => { f[key] = e.target.checked; } }), h('label', { class: 'form-check-label', for: 'sje-s-' + key, text: label }), hint ? h('div', { class: 'form-text', text: hint }) : null);
    async function save(e) {
        e.target.disabled = true;
        try {
            const patch = { siteName: f.siteName, notify: f.notify, notifyEmails: list(f.notifyEmails), confirmEmail: f.confirmEmail, verifyEmail: f.verifyEmail, reminderHours: Number(f.reminderHours), maxSeatsPerRegistration: Number(f.maxSeatsPerRegistration),
                            maxPer10min: Number(f.maxPer10min), maxPerEmailPerHour: Number(f.maxPerEmailPerHour), turnstile: f.turnstile };
            if (f.turnstile && boot.turnstile?.secret) patch.turnstileSecret = boot.turnstile.secret;
            if (f.turnstile && boot.turnstile && !boot.turnstile.siteKey) { toast('Save your Turnstile keys in the builder first (Settings → Keys).', 'warning'); return; }
            if (info.owner) { patch.admins = list(f.admins); patch.firebaseApiKey = f.firebaseApiKey.trim(); }
            const r = await api({ action: 'saveSettings', settings: patch });
            Object.assign(info.settings, r.settings); boot.onSaveTurnstile?.(f.turnstile);
            toast('Settings saved', 'success');
            if (!boot.onSaveTurnstile && f.turnstile) toast('Turnstile is on in the back end, but your published pages show the box only after the builder knows: open this plugin from the builder (not from /admin/), save once, then publish.', 'warning');          // the /admin/ page cannot write the project's flag: only the builder can
        } catch (err) { if (err.name === 'AuthError') throw err; toast(err.message, 'danger'); } finally { e.target.disabled = false; }
    }
    root.replaceChildren(h('div', { class: 'sjc-settings' }, h('div', { class: 'row g-3' },
        h('div', { class: 'col-lg-7' }, h('div', { class: 'card card-body' },
            h('h5', { text: 'E-mails' }), txt('siteName', 'Site name (used in e-mail subjects)'),
            chk('confirmEmail', 'E-mail attendees a confirmation', 'It includes a calendar file and a link to cancel. Waiting-list and “a place opened up” e-mails follow the same switch.'),
            chk('verifyEmail', 'Attendees confirm their e-mail address', 'A registration holds its seats for 30 minutes and counts once the person presses the link in the e-mail. Stops people registering other people’s addresses. Needs the confirmation e-mails above.'),
            chk('notify', 'E-mail me every new registration'), txt('notifyEmails', 'Send to', { placeholder: 'me@example.com, team@example.com' }, `Up to 5 addresses. Empty = ${info.email}.`),
            txt('reminderHours', 'Remind attendees this many hours before the start (0 = no reminders)', { type: 'number' }, 'Checked every hour; each person gets one reminder.'),
            h('hr'), h('h5', { text: 'Seats and spam protection' }),
            txt('maxSeatsPerRegistration', 'Most seats one registration may take', { type: 'number' }, 'An event can set a lower limit.'),
            h('p', { class: 'small text-muted', text: 'Always on: a hidden trap field, a minimum time to fill the form, names with links are refused, and the limits below.' }),
            h('div', { class: 'row' }, h('div', { class: 'col' }, txt('maxPer10min', 'Max per 10 minutes (all events)', { type: 'number' })), h('div', { class: 'col' }, txt('maxPerEmailPerHour', 'Max per address per hour', { type: 'number' }))),
            chk('turnstile', 'Ask visitors to pass Cloudflare Turnstile', boot.turnstile ? (boot.turnstile.siteKey ? 'Uses the Turnstile keys saved in the builder (Settings → Keys). Publish again after changing this.' : 'Save your Turnstile keys in the builder first: Settings → Keys → Spam protection.') : 'The Turnstile keys are saved in the builder (Settings → Keys → Spam protection). Switch it on here; the key is sent from the builder.'),
            turnstileTestRow({ h, api, toast }),
            info.owner ? [h('hr'), h('h5', { text: 'Access' }), accessList(f, 'admins', { label: 'Other Google accounts allowed to manage events', hint: 'Only you (the owner) can change this list.' }),
                txt('firebaseApiKey', 'Firebase web API key (for the stand-alone /admin/ page)', { placeholder: 'AIza…' }, 'From your Firebase project → Project settings → Your apps → Web app → apiKey.')] : null,
            h('div', { class: 'd-flex gap-2' }, h('button', { class: 'btn btn-primary', type: 'button', text: 'Save settings', onclick: save }),
                h('button', { class: 'btn btn-outline-secondary', type: 'button', text: 'Send me a test email', onclick: async () => { const r = await api({ action: 'test' }); toast(r.ok ? 'Test email sent to ' + info.email : 'Email quota reached or blocked', r.ok ? 'success' : 'warning'); } })))),
        h('div', { class: 'col-lg-5' }, h('div', { class: 'card card-body' }, h('h5', { text: 'Your setup' }),
            h('p', { class: 'small text-muted mb-2', text: `Signed in as ${info.email} (${info.owner ? 'owner' : 'admin'}) · script v${info.version}` }),
            info.sheetUrl ? h('div', null, h('a', { href: info.sheetUrl, target: '_blank', rel: 'noopener', text: 'Your Google Sheet (events and registrations)' })) : null,
            h('p', { class: 'small text-muted mt-3 mb-0', text: 'Events and registrations are rows in your own Google Sheet. Deleting the plugin from the builder does not delete them. Add the “Events” block to a page to show them on your site.' }))))));
}
