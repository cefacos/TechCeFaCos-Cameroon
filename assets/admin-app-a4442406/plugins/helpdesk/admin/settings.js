/** settings.js — team, saved replies, targets and retention, the channels' status, and the data. Only the owner changes settings; agents see them. */
import { h, toast } from './dom.js';
import { accessList } from '../../shared/access-list.js';
import { askConfirm } from './dialog.js';
import { CHANNELS } from './channels.js';

const list = (str) => str.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

export async function settingsView(root, ctx) {
    const { api, info } = ctx;
    const s = info.settings;
    const g = { admins: (s.admins || []).join(', '), firstResponseMinutes: s.firstResponseMinutes, retentionDays: s.retentionDays || 0, siteName: s.siteName || '' };
    const readOnly = !info.owner;
    const txt = (key, label, extra = {}, hint) => h('div', { class: 'mb-3' }, h('label', { class: 'form-label small', for: 'sjh-s-' + key, text: label }),
        h('input', { id: 'sjh-s-' + key, class: 'form-control', type: extra.type || 'text', placeholder: extra.placeholder || '', value: g[key], disabled: readOnly, oninput: (e) => { g[key] = e.target.value; } }),
        hint ? h('div', { class: 'form-text', text: hint }) : null);

    const repliesBox = h('div');
    let replies = (await api({ action: 'listReplies' })).replies;
    function paintReplies() {
        repliesBox.replaceChildren(...replies.map((r) => replyCard(r)), h('button', { class: 'btn btn-sm btn-outline-primary', type: 'button', onclick: () => { replies.push({ id: '', title: '', en: '', ar: '' }); paintReplies(); } }, h('i', { class: 'bi bi-plus-lg me-1' }), 'Add a saved reply'));
    }
    function replyCard(r) {
        const f = r._draft || (r._draft = { ...r });          // unsaved edits live on the reply itself, so drawing the list again does not drop them
        const save = async () => { try { const out = await api({ action: 'saveReply', id: f.id, title: f.title, en: f.en, ar: f.ar }); f.id = out.id; Object.assign(r, f); toast('Saved', 'success'); } catch (e) { if (e.name === 'AuthError') throw e; toast(e.code === 'bad-request' ? 'Give it a title and a text.' : e.message, 'danger'); } };
        const del = async () => { if (f.id) { if (!(await askConfirm('Delete this saved reply?', { confirmText: 'Delete' }))) return; await api({ action: 'deleteReply', id: f.id }); } replies = replies.filter((x) => x !== r); paintReplies(); };
        return h('div', { class: 'card card-body mb-2' },
            h('input', { class: 'form-control form-control-sm mb-2', placeholder: 'Title (only you see it)', value: f.title, 'aria-label': 'Title', oninput: (e) => { f.title = e.target.value; } }),
            h('textarea', { class: 'form-control form-control-sm mb-2', rows: 2, placeholder: 'Text in English', value: f.en, 'aria-label': 'English text', oninput: (e) => { f.en = e.target.value; }, text: f.en }),
            h('textarea', { class: 'form-control form-control-sm mb-2', rows: 2, dir: 'rtl', placeholder: 'النص بالعربية', 'aria-label': 'Arabic text', oninput: (e) => { f.ar = e.target.value; }, text: f.ar }),
            h('div', { class: 'd-flex gap-2' }, h('button', { class: 'btn btn-sm btn-primary', type: 'button', text: 'Save', onclick: save }), h('button', { class: 'btn btn-sm btn-outline-danger', type: 'button', text: 'Delete', onclick: del })));
    }
    paintReplies();

    /** The team: the hub's list, then every connected channel gets the same agents added (it has the owner's sign-in; agents cannot do this themselves). */
    async function saveTeam(e) {
        e.target.disabled = true;
        try {
            const r = await api({ action: 'saveSettings', settings: { admins: list(g.admins), firstResponseMinutes: Number(g.firstResponseMinutes), retentionDays: Number(g.retentionDays), siteName: g.siteName } });
            Object.assign(info.settings, r.settings); ctx.agents = r.agents; info.agents = r.agents;
            const failed = [];
            for (const ch of ctx.channels) {
                try {
                    const cur = (await ch.call({ action: 'info' })).settings.admins || [];
                    const merged = [...new Set([...cur, ...list(g.admins)])];
                    if (merged.length !== cur.length) await ch.call({ action: 'saveSettings', settings: { admins: merged } });
                } catch (err) { if (err.name === 'AuthError') throw err; failed.push(ch.name); }
            }
            toast(failed.length ? `Saved. Add the agents to ${failed.join(', ')} yourself: they did not accept the change.` : 'Saved. Agents were added to your connected channels too.', failed.length ? 'warning' : 'success');
        } catch (err) { if (err.name === 'AuthError') throw err; toast(err.message, 'danger'); } finally { e.target.disabled = false; }
    }
    const purge = async () => { if (!(await askConfirm('Delete solved tickets older than the retention period now? This cannot be undone.', { confirmText: 'Delete' }))) return; try { const r = await api({ action: 'purge' }); toast(`${r.removed} tickets removed`, 'success'); } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); } };

    /** My settings: every agent's own name, signature and e-mail choice. Saved for THIS account only. */
    const me = { name: '', signature: '', notifyNew: false, ...(info.me || {}) };
    const saveMe = async (e) => {
        e.target.disabled = true;
        try {
            const r = await api({ action: 'saveMyProfile', profile: { name: me.name, signature: me.signature, notifyNew: me.notifyNew } });
            info.me = r.me; info.names = r.names; toast('Saved', 'success');
        } catch (err) { if (err.name === 'AuthError') throw err; toast(err.message, 'danger'); } finally { e.target.disabled = false; }
    };
    const myCard = h('div', { class: 'card card-body mb-3', 'data-sjh': 'my-settings' }, h('h5', { text: 'My settings' }),
        h('p', { class: 'small text-muted', text: `Only for ${ctx.email}. Other agents have their own.` }),
        h('div', { class: 'mb-3' }, h('label', { class: 'form-label small', for: 'sjh-me-name', text: 'Name shown on my replies and notes' }),
            h('input', { id: 'sjh-me-name', class: 'form-control', maxlength: 40, placeholder: ctx.email, value: me.name, oninput: (e) => { me.name = e.target.value; } })),
        h('div', { class: 'mb-3' }, h('label', { class: 'form-label small', for: 'sjh-me-sig', text: 'Signature added to the end of my replies' }),
            h('textarea', { id: 'sjh-me-sig', class: 'form-control', rows: 3, maxlength: 400, dir: 'auto', placeholder: 'Best regards,\nSara', oninput: (e) => { me.signature = e.target.value; }, text: me.signature })),
        h('div', { class: 'form-check mb-3' }, h('input', { id: 'sjh-me-notify', class: 'form-check-input', type: 'checkbox', checked: me.notifyNew, onchange: (e) => { me.notifyNew = e.target.checked; } }),
            h('label', { class: 'form-check-label small', for: 'sjh-me-notify', text: 'E-mail me when a new ticket arrives' })),
        h('div', null, h('button', { class: 'btn btn-primary', type: 'button', text: 'Save my settings', onclick: saveMe })));

    const have = new Set(ctx.channels.map((c) => c.id));
    const failed = new Set((ctx.failed || []).map((f) => f.id));
    root.replaceChildren(h('div', { class: 'sjc-settings' }, h('div', { class: 'row g-3' },
        h('div', { class: 'col-lg-7' }, myCard,
            h('div', { class: 'card card-body mb-3' }, h('h5', { text: 'Saved replies' }), h('p', { class: 'small text-muted', text: 'Pick one in a ticket and it fills the reply box in the ticket\'s language; edit it before sending.' }), repliesBox)),
        h('div', { class: 'col-lg-5' },
            h('div', { class: 'card card-body mb-3' }, h('h5', { text: 'Team and targets' }),
                readOnly ? h('p', { class: 'small text-muted', text: 'Only the owner changes these settings.' }) : null,
                txt('siteName', 'Site name'),
                accessList(g, 'admins', { label: 'Agents (Google accounts)', readOnly, placeholder: 'agent@example.com', hint: 'They can work tickets, customers and notes, not settings. Saving also adds them to Live Chat and Contact (removing someone here does not remove them there: do that in each plugin).' }),
                txt('firstResponseMinutes', 'First-answer target (minutes)', { type: 'number' }, 'Slower first answers are flagged on the ticket.'),
                txt('retentionDays', 'Delete solved tickets after this many days (0 = keep)', { type: 'number' }, 'Their notes and transcripts go too. Runs once a day.'),
                h('div', { class: 'd-flex gap-2' }, h('button', { class: 'btn btn-primary', type: 'button', text: 'Save', disabled: readOnly, onclick: saveTeam }),
                    h('button', { class: 'btn btn-outline-secondary', type: 'button', text: 'Delete old now', disabled: readOnly, onclick: purge }))),
            h('div', { class: 'card card-body mb-3' }, h('h5', { text: 'Channels' }),
                Object.entries(CHANNELS).map(([id, name]) => h('div', { class: 'd-flex justify-content-between small py-1' }, h('span', { text: name }),
                    h('span', { class: have.has(id) ? (failed.has(id) ? 'text-warning' : 'text-success') : 'text-muted', text: have.has(id) ? (failed.has(id) ? 'not answering' : 'connected') : 'not installed' }))),
                h('div', { class: 'd-flex justify-content-between small py-1 text-muted' }, h('span', { text: 'E-mail inbox' }), h('span', { text: 'coming later' })),
                h('p', { class: 'small text-muted mt-2 mb-0', text: 'A channel connects by itself once its plugin is installed. Removing a plugin keeps its tickets here, marked “channel removed”.' })),
            h('div', { class: 'card card-body' }, h('h5', { text: 'Your data' }),
                h('p', { class: 'small text-muted mb-2', text: `Signed in as ${ctx.email} (${info.owner ? 'owner' : 'agent'}) · script v${info.version}` }),
                info.sheetUrl ? h('div', null, h('a', { href: info.sheetUrl, target: '_blank', rel: 'noopener', text: 'Open the helpdesk Google Sheet' })) : null,
                h('p', { class: 'small text-muted mt-2 mb-0', text: 'Customers, tickets, notes and transcripts are rows in your own Google Sheet. The messages themselves stay in each channel. Deleting the plugin does not delete them.' }))))));
}
