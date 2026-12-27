/** settings.js — business, booking rules, notifications, spam protection, who may sign in. Owner only. */
import { h, toast } from '../../contact/admin/dom.js';
import { errorText } from './modal.js';
import { turnstileTestRow } from '../../shared/turnstile-test.js';

const TZ = (Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : ['UTC']);

export async function settingsView(root, ctx) {
    const { api, boot, info } = ctx;
    const s = (await api({ action: 'info' })).settings;
    const f = { ...s, notifyEmails: (s.notifyEmails || []).join(', '), admins: (s.admins || []).map((a) => ({ ...a })) };

    const field = (key, label, type = 'text', extra = {}, hint) => h('div', { class: 'mb-3' }, h('label', { class: 'form-label small', text: label }),
        h('input', { class: 'form-control', type, value: f[key] ?? '', ...extra, oninput: (e) => { f[key] = type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value; } }),
        hint ? h('div', { class: 'form-text', text: hint }) : null);
    const select = (key, label, opts, hint) => h('div', { class: 'mb-3' }, h('label', { class: 'form-label small', text: label }),
        h('select', { class: 'form-select', onchange: (e) => { f[key] = isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value); } },
            opts.map(([v, l]) => h('option', { value: v, text: l, selected: String(f[key]) === String(v) }))), hint ? h('div', { class: 'form-text', text: hint }) : null);
    const check = (key, label, hint, disabled) => h('div', { class: 'form-check form-switch mb-3' }, h('input', { class: 'form-check-input', type: 'checkbox', id: 'sjbk-' + key, checked: !!f[key] && !disabled, disabled: disabled ? true : null, onchange: (e) => { f[key] = e.target.checked; } }),
        h('label', { class: 'form-check-label', for: 'sjbk-' + key, text: label }), hint ? h('div', { class: 'form-text', text: hint }) : null);

    const adminsBox = h('div');
    const paintAdmins = () => {
        adminsBox.replaceChildren(...f.admins.map((a, i) => h('div', { class: 'd-flex gap-2 mb-2' },
            h('input', { class: 'form-control', type: 'email', value: a.email, placeholder: 'name@gmail.com', 'aria-label': 'Google account', oninput: (e) => { a.email = e.target.value; } }),
            h('select', { class: 'form-select', style: { maxWidth: '190px' }, 'aria-label': 'Role', onchange: (e) => { a.role = e.target.value; } },
                h('option', { value: 'staff', text: 'Staff (bookings only)', selected: a.role !== 'owner' }), h('option', { value: 'owner', text: 'Manager (everything)', selected: a.role === 'owner' })),
            h('button', { type: 'button', class: 'btn btn-outline-danger', 'aria-label': 'Remove', onclick: () => { f.admins.splice(i, 1); paintAdmins(); } }, '×'))),
            h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', text: '+ Add a Google account', onclick: () => { f.admins.push({ email: '', role: 'staff' }); paintAdmins(); } }));
    };
    paintAdmins();

    /** A private calendar address: Google Calendar, Apple Calendar or Outlook can subscribe to it and show every open booking. Anyone with the address sees names and phone numbers, so it can be switched off or renewed. */
    const feedBox = h('div', { class: 'mb-3' });
    const paintFeed = (r) => {
        feedBox.replaceChildren(...[h('label', { class: 'form-label small', text: 'Calendar feed of all bookings' }),
            r.on ? h('input', { class: 'form-control form-control-sm mb-2', readonly: true, value: r.url, 'aria-label': 'Feed address', onfocus: (e) => e.target.select() }) : null,
            h('div', { class: 'd-flex gap-2 flex-wrap' },
                h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', text: r.on ? 'Make a new address' : 'Switch on', onclick: async () => { try { paintFeed(await api({ action: 'feedKey' })); } catch (err) { if (err.name === 'AuthError') throw err; toast(errorText(err.code), 'danger'); } } }),
                r.on ? h('button', { type: 'button', class: 'btn btn-sm btn-outline-danger', text: 'Switch off', onclick: async () => { try { paintFeed(await api({ action: 'feedKey', off: true })); } catch (err) { if (err.name === 'AuthError') throw err; toast(errorText(err.code), 'danger'); } } }) : null),
            h('div', { class: 'form-text', text: 'In Google Calendar: Other calendars → + → From URL. Keep the address private: it shows names and phone numbers. “Make a new address” stops the old one working.' })].filter(Boolean));
    };
    if (info.owner) api({ action: 'feedInfo' }).then(paintFeed).catch(() => {}); else feedBox.hidden = true;
    const t = boot.turnstile;
    const embed = h('code', { class: 'd-block p-2 bg-light border rounded small', text: '<div class="sj-booking"></div>' });

    async function save(e) {
        e.target.disabled = true;
        try {
            const patch = { ...f, notifyEmails: String(f.notifyEmails).split(/[\s,;]+/).filter(Boolean), admins: f.admins.filter((a) => a.email.trim()) };
            delete patch.turnstileSecretSet; delete patch.turnstile; delete patch.webhookSecretSet; delete patch.feedOn;
            if (!String(f.webhookSecret || '').trim()) delete patch.webhookSecret;                      // empty = keep the saved secret
            patch.turnstile = !!f.turnstile;
            if (f.turnstile && t && t.secret) patch.turnstileSecret = t.secret;                       // the dashboard hands over the site's secret; the /admin/ page never has it
            if (f.turnstile && t && !t.siteKey) { toast('Save your Turnstile keys in the builder first (Settings → Keys).', 'warning'); return; }
            if (!info.owner) { delete patch.admins; delete patch.firebaseApiKey; }
            const r = await api({ action: 'saveSettings', settings: patch });
            Object.assign(f, r.settings, { notifyEmails: (r.settings.notifyEmails || []).join(', '), admins: (r.settings.admins || []).map((a) => ({ ...a })) });
            paintAdmins();
            boot.onSaveTurnstile?.(!!f.turnstile);
            toast('Settings saved. Publish your site again if you changed the language or the business details shown on the page.', 'success');
            if (!boot.onSaveTurnstile && !!f.turnstile) toast('Turnstile is on in the back end, but your published pages show the box only after the builder knows: open this plugin from the builder (not from /admin/), save once, then publish.', 'warning');          // the /admin/ page cannot write the project's flag: only the builder can
            settingsView(root, ctx);          // draw the form again from what the script kept: a number it limited (600 days -> 365) is shown as saved
        } catch (err) { if (err.name === 'AuthError') throw err; toast(errorText(err.code), 'danger'); } finally { e.target.disabled = false; }
    }

    root.replaceChildren(h('div', { class: 'sjbk-page' }, h('div', { class: 'row g-4' },
        h('div', { class: 'col-lg-7' },
            h('h5', { text: 'Business' }), field('name', 'Business name'), field('address', 'Address (shown on calendar events)'), field('whatsapp', 'WhatsApp number (optional)', 'tel'), field('logoUrl', 'Logo address (https://…, optional)', 'url'),
            select('timezone', 'Time zone', [...new Set(['UTC', ...TZ, ...(f.timezone ? [f.timezone] : [])])].map((z) => [z, z])), select('locale', 'Booking page language', [['en', 'English'], ['ar', 'العربية']]),
            h('hr'), h('h5', { text: 'Booking rules (the default for every service)' }),
            select('slotMinutes', 'Time slot step', [[5, '5 minutes'], [10, '10 minutes'], [15, '15 minutes'], [20, '20 minutes'], [30, '30 minutes'], [45, '45 minutes'], [60, '60 minutes']]),
            field('leadHours', 'Minimum notice (hours)', 'number', { min: 0 }), field('windowDays', 'How far ahead customers can book (days)', 'number', { min: 1, max: 365 }),
            field('bufferMinutes', 'Free time kept between bookings (minutes)', 'number', { min: 0, step: 5 }), field('cancelBeforeHours', 'Customers may cancel or move up to (hours before)', 'number', { min: 0 }),
            check('allowLookup', 'Let customers find their booking again with phone number + date', 'For customers without an e-mail address (or who lost the link): they can then change or cancel it themselves. Switch it off if you prefer that they call you.'),
            field('maxOpenPerContact', 'Open bookings one phone number or e-mail may hold', 'number', { min: 1 }),
            check('requireConfirmation', 'Bookings need my confirmation first', 'Customers see “request received” and you confirm each one in the Waiting folder. The time is held meanwhile. This is the default for all services: a service can have its own choice under Services → Rules.'),
            field('retentionMonths', 'Delete bookings older than (months, 0 = keep)', 'number', { min: 0 }, 'Keeps the sheet small. Reports → Export CSV first if you want a backup.'),
            h('hr'), h('h5', { text: 'Notifications' }),
            check('notify', 'E-mail me new bookings'), field('notifyEmails', 'Send alerts to (empty = the script owner)', 'text', { placeholder: 'me@example.com, desk@example.com' }),
            check('inviteCustomers', 'Invite the customer to the calendar event', 'Google then sends them the invitation and its reminders, and they can add it to their own calendar. Needs their e-mail address.'),
            check('customerEmails', 'Send our own short confirmation e-mail', 'Used when no calendar invitation goes out (no e-mail address, or the switch above is off).'),
            select('agentRole', 'Specialists see their calendar as', [['writer', 'Editor (they can add time off to it)'], ['reader', 'Viewer']], 'Applies to calendars created from now on.'),
            h('hr'), h('h5', { text: 'Browser notifications' }),
            h('p', { class: 'small text-muted', text: info.pushLinked ? 'Sent through your Push plugin, besides the e-mails. Everyone still has to allow them once on each device. On an iPhone or iPad the site must first be added to the Home Screen.'
                : 'Needs the Push plugin: install it in the builder (Plugins → Push notifications), keep the builder open for a minute while signed in to Google, then publish. Your choices here are kept.' }),
            check('pushTeam', 'Specialists and managers may get booking alerts', 'New, changed and cancelled bookings. Specialists get their own, managers get all. Each specialist has a switch under Team & hours, and turns alerts on in the site’s /admin/ page.'),
            field('teamReminderHours', 'Remind the specialist before each appointment (hours, 0 = off)', 'number', { min: 0, max: 72 }),
            check('pushCustomers', 'Customers may ask for a reminder on their device', 'A “Remind me on this device” button after booking. They are told about changes too. Uses the reminder times below; two hours before when there are none.'),
            h('hr'), h('h5', { text: 'Automatic e-mails' }),
            h('p', { class: 'small text-muted', text: 'Sent every ten minutes when due, to customers who gave an e-mail address. Gmail allows about 100 e-mails a day on a free account.' }),
            h('div', { class: 'mb-3' }, h('label', { class: 'form-label small', text: 'Remind the customer before the appointment (hours, up to three, e.g. 24, 2)' }),
                h('input', { class: 'form-control', type: 'text', value: (f.reminderHours || []).join(', '), placeholder: '24, 2', oninput: (e) => { f.reminderHours = e.target.value.split(/[\s,;]+/).map(Number).filter((n) => n > 0); } }),
                h('div', { class: 'form-text', text: 'Empty = no reminders. A booking made after a reminder’s moment does not get that reminder.' })),
            field('followUpDays', 'Thank-you and “book again” e-mail after the visit (days, 0 = off)', 'number', { min: 0, max: 60 }),
            check('dailyDigest', 'Every morning, e-mail me the day’s appointments', 'Each specialist with an e-mail address gets their own list. Nothing is sent on a day without bookings.'),
            field('digestHour', 'Send it after this hour (0–23, the business’s clock)', 'number', { min: 0, max: 23 }),
            h('hr'), h('h5', { text: 'Connect other tools' }),
            h('p', { class: 'small text-muted', text: 'Send every booking to Zapier, Make, n8n or your own server, and subscribe to all bookings from any calendar app.' }),
            field('webhookUrl', 'Webhook address (https://…)', 'url', { placeholder: 'https://hooks.zapier.com/…' }, 'A JSON message is sent after every new, changed, confirmed or cancelled booking.'),
            field('webhookSecret', 'Secret (optional)', 'text', { placeholder: s.webhookSecretSet ? '(saved — type to replace)' : '', value: '', autocomplete: 'off' }, 'Sent as the X-Sitastic-Secret header so your receiver can check the message really is from this script.'),
            h('div', { class: 'mb-3 d-flex gap-2 align-items-center flex-wrap' }, h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', text: 'Send a test message', onclick: async (e) => {
                e.target.disabled = true;
                try { const r = await api({ action: 'webhookTest' }); toast(r.delivered ? 'The test message was delivered.' : (r.status ? `The address answered ${r.status}.` : 'The address could not be reached.'), r.delivered ? 'success' : 'warning'); }
                catch (err) { if (err.name === 'AuthError') throw err; toast(err.code === 'no-webhook' ? 'Save a webhook address first.' : errorText(err.code), 'warning'); } finally { e.target.disabled = false; }
            } }), h('span', { class: 'form-text', text: 'Save first, then test.' })),
            feedBox,
            h('hr'), h('h5', { text: 'Spam protection' }),
            h('p', { class: 'small text-muted', text: 'Always on: hidden trap field, minimum fill time, limits per visitor and per hour.' }),
            check('turnstile', 'Ask customers to pass Cloudflare Turnstile', t ? (t.siteKey ? 'Uses the Turnstile keys saved in the builder (Settings → Keys). Publish again after changing this.' : 'Save your Turnstile keys in the builder first: Settings → Keys → Spam protection.')
                : 'The Turnstile keys are saved in the builder (Settings → Keys → Spam protection) and shared by every plugin. Switch it on here; the key is sent from the builder.'),
            turnstileTestRow({ h, api, toast }),
            info.owner ? [h('hr'), h('h5', { text: 'Who may sign in' }), h('p', { class: 'small text-muted', text: 'You, the owner of the script, are always allowed. Staff see and handle bookings only; managers see everything but cannot change this list.' }), adminsBox] : null,
            h('div', { class: 'sjbk-savebar' }, h('button', { type: 'button', class: 'btn btn-primary', text: 'Save settings', onclick: save }))),
        h('div', { class: 'col-lg-5' }, h('div', { class: 'border rounded p-3' }, h('h6', { text: 'Your setup' }),
            h('p', { class: 'small text-muted mb-2', text: `Signed in as ${info.email} (${info.role}) · script v${info.version}` }),
            info.sheetUrl ? h('div', null, h('a', { href: info.sheetUrl, target: '_blank', rel: 'noopener', text: 'Open the bookings spreadsheet' })) : null,
            h('p', { class: 'small text-muted mt-3 mb-1', text: 'Put this on any page (or use the Booking block) to show the booking form:' }), embed,
            h('p', { class: 'small text-muted mt-3 mb-0', text: 'Bookings are events in your specialists’ Google calendars. Changing or deleting an event there changes the booking within ten minutes.' }))))));
}
