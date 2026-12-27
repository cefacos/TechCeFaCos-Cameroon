/** settings.js — per form: who is emailed, auto-reply, statuses, limits, retention. Plugin-wide: site name, spam protection, access. */
import { h, toast } from './dom.js';
import { accessList } from '../../shared/access-list.js';
import { formPicker } from './ui.js';
import { turnstileTestRow } from '../../shared/turnstile-test.js';
import { askConfirm } from './dialog.js';

const list = (str) => str.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
const lines = (str) => str.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

export async function settingsView(root, ctx) {
    const { api, info, boot } = ctx;
    const s = info.settings;
    const g = { siteName: s.siteName || '', turnstile: !!s.turnstile, maxPer10min: s.maxPer10min, admins: (s.admins || []).join(', '), copyAdmin: s.copyAdmin !== false, firebaseApiKey: s.firebaseApiKey || '' };
    let fs = null; const f = {};

    const txt = (store, key, label, extra = {}, hint) => h('div', { class: 'mb-3' }, h('label', { class: 'form-label small', text: label }),
        extra.rows ? h('textarea', { class: 'form-control', rows: extra.rows, oninput: (e) => { store[key] = e.target.value; }, text: store[key] })
                   : h('input', { class: 'form-control', type: extra.type || 'text', placeholder: extra.placeholder || '', value: store[key], oninput: (e) => { store[key] = e.target.value; } }),
        hint ? h('div', { class: 'form-text', text: hint }) : null);
    const chk = (store, key, label, hint) => h('div', { class: 'form-check form-switch mb-3' }, h('input', { class: 'form-check-input', type: 'checkbox', id: 'sjf-' + key, checked: !!store[key], onchange: (e) => { store[key] = e.target.checked; } }),
        h('label', { class: 'form-check-label', for: 'sjf-' + key, text: label }), hint ? h('div', { class: 'form-text', text: hint }) : null);

    const formPane = h('div', { class: 'card card-body mb-3' });
    function paintForm() {
        const form = ctx.form();
        if (!form) { formPane.replaceChildren(h('p', { class: 'text-muted mb-0', text: 'Settings for each form appear here once you have a form.' })); return; }
        fs = form.settings;
        Object.assign(f, { recipients: (fs.recipients || []).join(', '), notify: fs.notify !== false, copy: fs.copy || 'default', arEnabled: !!fs.autoReply?.enabled, arSubject: fs.autoReply?.subject || '', arBody: fs.autoReply?.body || '',
            statuses: (fs.statuses || []).join('\n'), maxPer10min: fs.maxPer10min, maxPerEmailPerHour: fs.maxPerEmailPerHour, retentionDays: fs.retentionDays || 0 });
        const names = form.fields.map((x) => `{${x.id}}`).join(' ');
        formPane.replaceChildren(
            h('div', { class: 'd-flex align-items-center gap-2 mb-3' }, h('h5', { class: 'mb-0', text: 'This form' }), formPicker(ctx, paintForm)),
            chk(f, 'notify', 'Email new submissions', 'Goes to the addresses below and to the Editors of the page. The email contains every answer; replying to it answers the sender (when the form asks for an email).'),
            h('div', { class: 'mb-3' }, h('label', { class: 'form-label small', for: 'sjf-copy', text: 'Send a copy to the admin (you)' }),
                h('select', { class: 'form-select', id: 'sjf-copy', onchange: (e) => { f.copy = e.target.value; } },
                    [['default', `Default (${s.copyAdmin !== false ? 'yes' : 'no'})`], ['yes', 'Yes'], ['no', 'No']].map(([v, label]) => h('option', { value: v, selected: v === f.copy, text: label }))),
                h('div', { class: 'form-text', text: 'When a form has nobody else to tell, you get the email whatever this says.' })),
            txt(f, 'recipients', 'Also send to', { placeholder: 'team@example.com' }, 'Up to 5 addresses, besides the Editors of the page.'),
            h('hr'), h('h6', { text: 'Auto-reply to the sender' }),
            chk(f, 'arEnabled', 'Send a receipt', 'Goes to the email address the visitor typed. Uses your Gmail quota (about 100 a day on a personal account).'),
            txt(f, 'arSubject', 'Subject (optional)', { placeholder: 'We received your submission' }),
            txt(f, 'arBody', 'Message (optional)', { rows: 4 }, `You can use {all} for a copy of the answers and ${names}. Empty = a friendly default in the visitor’s language.`),
            h('hr'), h('h6', { text: 'Statuses' }),
            txt(f, 'statuses', 'Steps after “new”, one per line', { rows: 4 }, 'For example Interview, Accepted, Rejected. “new” and “spam” always exist. Submissions keep their old status if you rename one.'),
            h('hr'), h('h6', { text: 'Limits' }),
            h('div', { class: 'row' }, h('div', { class: 'col' }, txt(f, 'maxPer10min', 'Max per 10 minutes (this form)', { type: 'number' })), h('div', { class: 'col' }, txt(f, 'maxPerEmailPerHour', 'Max per sender per hour', { type: 'number' }))),
            txt(f, 'retentionDays', 'Delete submissions after this many days (0 = keep)', { type: 'number' }, 'Applies automatically once a day. Use it for personal data you should not keep (CVs, IDs).'),
            h('div', { class: 'd-flex gap-2' },
                h('button', { class: 'btn btn-primary', type: 'button', text: 'Save this form', onclick: saveForm }),
                h('button', { class: 'btn btn-outline-secondary', type: 'button', text: 'Delete old submissions now', onclick: purge })),
            h('hr'),
            h('p', { class: 'form-text mt-0', text: 'A form you no longer use can be taken off this list. Its tab with every answer stays in your Google Sheet. A form that is still switched on in your pages comes back by itself.' }),
            h('div', null, h('button', { class: 'btn btn-sm btn-outline-danger', type: 'button', text: 'Remove this form from the list', onclick: removeForm })));
    }

    /** A number box left empty or out of range would be saved as the smallest allowed value ("1 per 10 minutes"): ask for a number instead. */
    function badNumber(rules) {
        const bad = rules.find(([value, min, max]) => String(value ?? '').trim() === '' || !(Number(value) >= min && Number(value) <= max));
        if (bad) toast(`“${bad[3]}” needs a number from ${bad[1]} to ${bad[2]}.`, 'warning');
        return !!bad;
    }

    async function saveForm(e) {
        if (badNumber([[f.maxPer10min, 1, 1000, 'Max per 10 minutes'], [f.maxPerEmailPerHour, 1, 100, 'Max per sender per hour'], [f.retentionDays, 0, 3650, 'Delete after this many days']])) return;
        e.target.disabled = true;
        try {
            const formId = ctx.formId;          // the form this save is for: the selection may change before the answer comes
            const patch = { recipients: list(f.recipients), notify: f.notify, copy: f.copy, autoReply: { enabled: f.arEnabled, subject: f.arSubject, body: f.arBody },
                statuses: lines(f.statuses), maxPer10min: Number(f.maxPer10min), maxPerEmailPerHour: Number(f.maxPerEmailPerHour), retentionDays: Number(f.retentionDays) };
            const r = await api({ action: 'saveFormSettings', form: formId, settings: patch });
            const at = info.forms.findIndex((x) => x.id === formId); if (at >= 0) info.forms[at] = r.form;
            toast('Saved', 'success'); if (ctx.formId === formId) paintForm();
        } catch (err) { if (err.name === 'AuthError') throw err; toast(err.message, 'danger'); } finally { e.target.disabled = false; }
    }
    async function purge() {
        const saved = Number(info.forms.find((x) => x.id === ctx.formId)?.settings?.retentionDays) || 0;          // the script purges by the SAVED period, so that is the one to name
        if (!saved) { toast('Set a number of days first, then save.', 'warning'); return; }
        if (saved !== Number(f.retentionDays)) { toast('Save the new number of days first. The clean-up uses the saved value.', 'warning'); return; }
        if (!(await askConfirm(`Delete every submission older than ${saved} days now? This cannot be undone.`, { confirmText: 'Delete' }))) return;
        try { const r = await api({ action: 'purge', form: ctx.formId }); toast(`${r.deleted} deleted`, 'success'); await ctx.refresh(); } catch (err) { if (err.name === 'AuthError') throw err; toast(err.message, 'danger'); }
    }

    async function removeForm() {
        const form = ctx.form();
        if (!(await askConfirm(`Remove “${form.name}” from the list? Its answers stay in your Google Sheet, but they are no longer shown here.`, { confirmText: 'Remove' }))) return;
        try {
            await api({ action: 'removeForm', form: form.id });
            await ctx.refresh();
            ctx.formId = info.forms[0]?.id || '';
            toast('Removed', 'success'); paintForm();
        } catch (err) { if (err.name === 'AuthError') throw err; toast(err.message, 'danger'); }
    }

    async function saveGlobal(e) {
        if (badNumber([[g.maxPer10min, 1, 1000, 'Max submissions per 10 minutes']])) return;
        e.target.disabled = true;
        try {
            const patch = { siteName: g.siteName, maxPer10min: Number(g.maxPer10min), turnstile: g.turnstile, copyAdmin: g.copyAdmin };
            if (g.turnstile && boot.turnstile?.secret) patch.turnstileSecret = boot.turnstile.secret;
            if (g.turnstile && boot.turnstile && !boot.turnstile.siteKey) { toast('Save your Turnstile keys in the builder first (Settings → Keys).', 'warning'); return; }
            if (info.owner) { patch.admins = list(g.admins); patch.firebaseApiKey = g.firebaseApiKey.trim(); }
            const r = await api({ action: 'saveSettings', settings: patch });
            Object.assign(info.settings, r.settings);
            boot.onSaveTurnstile?.(g.turnstile);
            toast('Settings saved', 'success');
            if (!boot.onSaveTurnstile && g.turnstile) toast('Turnstile is on in the back end, but your published pages show the box only after the builder knows: open this plugin from the builder (not from /admin/), save once, then publish.', 'warning');          // the /admin/ page cannot write the project's flag: only the builder can
        } catch (err) { if (err.name === 'AuthError') throw err; toast(err.message, 'danger'); } finally { e.target.disabled = false; }
    }

    paintForm();
    root.replaceChildren(h('div', { class: 'sjc-settings' }, h('div', { class: 'row g-3' },
        h('div', { class: 'col-lg-7' }, formPane),
        h('div', { class: 'col-lg-5' },
            h('div', { class: 'card card-body mb-3' }, h('h5', { text: 'All forms' }),
                txt(g, 'siteName', 'Site name (used in email subjects)'),
                txt(g, 'maxPer10min', 'Max submissions per 10 minutes (every form together)', { type: 'number' }),
                h('p', { class: 'small text-muted', text: 'Always on: hidden honeypot field, minimum fill time, link-heavy or keyboard-mash answers are filed as spam.' }),
                chk(g, 'copyAdmin', 'Send me a copy of submissions that go to others', 'The default for every form; each form can say otherwise.'),
                chk(g, 'turnstile', 'Ask visitors to pass Cloudflare Turnstile', boot.turnstile
                    ? (boot.turnstile.siteKey ? 'Uses the Turnstile keys saved in the builder (Settings → Keys). Publish again after changing this.' : 'Save your Turnstile keys in the builder first: Settings → Keys → Spam protection.')
                    : 'The Turnstile keys are saved in the builder (Settings → Keys → Spam protection). Switch it on here; the key is sent from the builder.'),
                turnstileTestRow({ h, api, toast }),
                info.owner ? [h('hr'), h('h6', { text: 'Access' }), accessList(g, 'admins', { label: 'Other Google accounts allowed to open the forms', hint: 'Only you (the owner) can change this list.' }),
                    h('p', { class: 'small text-muted', text: `From the site’s Users: ${(s.managers || []).length} Admin(s) see every form, ${(s.editors || []).length} Editor(s) see the forms of their own pages.` }),
                    txt(g, 'firebaseApiKey', 'Firebase web API key (for the stand-alone /admin/ page)', { placeholder: 'AIza…' }, 'From your Firebase project → Project settings → Your apps → Web app → apiKey.')] : null,
                h('div', { class: 'd-flex gap-2' }, h('button', { class: 'btn btn-primary', type: 'button', text: 'Save', onclick: saveGlobal }),
                    h('button', { class: 'btn btn-outline-secondary', type: 'button', text: 'Send me a test email', onclick: async () => { const r = await api({ action: 'test' }); toast(r.ok ? 'Test email sent to ' + info.email : 'Email quota reached or blocked', r.ok ? 'success' : 'warning'); } }))),
            h('div', { class: 'card card-body' }, h('h5', { text: 'Your setup' }),
                h('p', { class: 'small text-muted mb-2', text: `Signed in as ${info.email} (${info.owner ? 'owner' : 'admin'}) · script v${info.version}` }),
                info.sheetUrl ? h('div', null, h('a', { href: info.sheetUrl, target: '_blank', rel: 'noopener', text: 'Your Google Sheet (all forms)' })) : null,
                h('p', { class: 'small text-muted mt-3 mb-0', text: 'Every submission is a row in your own Google Sheet, one tab per form. Deleting the plugin from the builder does not delete them.' }))))));
}
