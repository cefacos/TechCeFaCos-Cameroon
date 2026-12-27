/** inbox.js — a mail-client layout: folders | message list | reading pane. Reply, status, delete, CSV export. */
import { h, toast, csvCell, download, fmtDate } from './dom.js';

import { askConfirm } from './dialog.js';
import { core as sig } from '../../../js/signature_core.js';
const FOLDERS = [['inbox', 'Inbox', 'inbox'], ['new', 'Unread', 'envelope'], ['sent', 'Sent', 'send'], ['archived', 'Archive', 'archive'], ['spam', 'Junk', 'slash-circle']];
/** Inbox and Sent are not statuses of the script: the latest messages are read whole and sorted out here. */
const LOCAL = { inbox: (m) => m.status === 'new' || m.status === 'read', sent: (m, replied) => replied.has(m.id) && m.status !== 'spam' };
const icon = (name) => h('i', { class: 'bi bi-' + name });

/** A round initial in a colour taken from the sender (same sender, same colour). */
function avatar(m, big) {
    const f = m.fields; const s = (f.name || f.email || '?').trim();
    let hash = 0; for (const c of (f.email || s)) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
    return h('span', { class: 'sjc-avatar' + (big ? ' sjc-avatar-lg' : ''), style: { background: `hsl(${hash % 360} 45% 42%)` }, 'aria-hidden': 'true', text: (Array.from(s)[0] || '?').toUpperCase() });
}

export async function inboxView(root, ctx) {
    const { api, info } = ctx;
    const st = { filter: 'new', q: '', rows: [], total: 0, selected: null };
    let counts = info.counts || {};
    const replied = new Map();              // message id → time of the latest reply sent from here
    const PAGE = 100;
    /** Everything started by a click: a failure is said, an ended sign-in asks again. Nothing stays on “Loading…”. */
    const guard = (fn) => async (...args) => {
        try { return await fn(...args); } catch (e) {
            if (e.name === 'AuthError') { ctx.expired?.(); return; }
            toast(e.message, 'danger');
            if (listBox.textContent === 'Loading…') listBox.replaceChildren(h('div', { class: 'p-3 text-danger', role: 'alert', text: e.message }));
        }
    };

    let blocked = info.blocked || [];       // senders whose messages go straight to Junk
    const UPDATE = 'Your Contact script is an older version. Press “Update script” on the Contact card in Plugins.';
    const blockedBox = h('div', { class: 'sjc-blocked small px-3 py-2' });

    const foldersBox = h('nav', { class: 'sjc-folders', 'aria-label': 'Folders' });
    const search = h('input', { class: 'form-control form-control-sm', type: 'search', placeholder: 'Search messages…', 'aria-label': 'Search messages',
        onkeydown: (e) => { if (e.key === 'Enter') { st.q = e.target.value.trim(); guard(load)(); } } });
    const more = h('button', { type: 'button', class: 'btn btn-sm btn-link', 'data-more': '', text: 'Show older messages', onclick: () => guard(loadMore)() });
    const listBox = h('div', { class: 'sjc-list', role: 'list' });
    const note = h('div', { class: 'sjc-note small text-muted' });
    const readingBox = h('section', { class: 'sjc-reading', 'aria-live': 'polite' });
    const title = h('div', { class: 'sjc-listtitle fw-semibold' });

    const mail = h('div', { class: 'sjc-mail' },
        foldersBox,
        h('section', { class: 'sjc-listpane' },
            h('div', { class: 'sjc-listbar' }, title, h('div', { class: 'ms-auto d-flex gap-1' },
                h('button', { type: 'button', class: 'btn btn-sm btn-light', title: 'Refresh', 'aria-label': 'Refresh', onclick: () => guard(refresh)() }, icon('arrow-clockwise')),
                h('button', { type: 'button', class: 'btn btn-sm btn-light', title: 'Export as CSV', 'aria-label': 'Export as CSV', onclick: exportCsv }, icon('download')))),
            h('div', { class: 'sjc-searchbar' }, search), note, blockedBox, listBox, more),
        readingBox);
    root.replaceChildren(mail);

    function paintFolders() {
        const label = (FOLDERS.find(([k]) => k === st.filter) || FOLDERS[0])[1];
        title.textContent = label;
        foldersBox.replaceChildren(
            h('div', { class: 'sjc-folders-head', text: 'Contact' }),
            ...FOLDERS.map(([key, text, ic]) => {
                const n = key === 'inbox' ? (counts.new || 0) : key === 'sent' ? replied.size : (counts[key] || 0);
                return h('button', { type: 'button', 'data-folder': key, class: 'sjc-folder' + (st.filter === key ? ' active' : ''), onclick: () => { st.filter = key; st.selected = null; mail.classList.remove('sjc-has-selection'); guard(load)(); } },
                    icon(ic), h('span', { class: 'sjc-folder-name', text }), n ? h('span', { class: 'sjc-count' + (key === 'new' || key === 'inbox' ? ' sjc-count-new' : ''), text: String(n) }) : null);
            }),
            h('div', { class: 'sjc-folders-spacer' }),
            info.owner ? h('button', { type: 'button', class: 'sjc-folder', onclick: () => ctx.go && ctx.go('settings') }, icon('gear'), h('span', { class: 'sjc-folder-name', text: 'Settings' })) : '',        // site-wide settings are the owner's
            info.email ? h('div', { class: 'sjc-folders-foot small text-muted', text: info.email }) : '');
    }

    async function refresh() {
        try { const i = await api({ action: 'info' }); counts = i.counts; } catch (e) { if (e.name === 'AuthError') throw e; }
        await load();
    }

    /** Which messages have an answer: the script's channel view dates a conversation by its latest reply. */
    async function loadReplied() {
        try {
            const out = new Map();
            for (let at = 0; at < 5000; at += 200) {          // every conversation, not only the latest 200: a reply to an older message must still show
                const r = await api({ action: 'channelList', status: 'all', limit: 200, offset: at });
                (r.items || []).forEach((i) => out.set(i.ref, i.updated));
                if (!(Number(r.total) > at + 200)) break;
            }
            return out;
        } catch (e) { if (e.name === 'AuthError') throw e; return new Map(); }
    }

    /** One page of a folder. `replied` is compared with each message's own time: no reply means the two are equal. */
    async function fetchFolder({ limit, offset = 0 }) {
        const local = LOCAL[st.filter];
        const times = await loadReplied();
        const note_ = (list) => { for (const m of list) if (times.get(m.id) > Date.parse(m.ts)) replied.set(m.id, times.get(m.id)); };
        if (!local) { const r = await api({ action: 'list', status: st.filter, q: st.q, limit, offset }); note_(r.messages); return r; }
        // read in steps until the wanted page of this folder is full (or there is nothing older)
        const rows = [];
        let at = 0, total = 0;
        do {
            const r = await api({ action: 'list', status: 'all', q: st.q, limit: 200, offset: at });
            note_(r.messages);
            rows.push(...r.messages.filter((m) => local(m, replied)));
            total = r.total; at += 200;
        } while (rows.length < offset + limit && at < total && at < 5000);
        return { messages: rows.slice(offset, offset + limit), total: at < total ? total : rows.length, older: at < total || rows.length > offset + limit };
    }

    function paintMore(r) {
        const older = r.older !== undefined ? r.older : st.total > st.rows.length;
        note.textContent = older && st.rows.length ? `Showing the latest ${st.rows.length}.` : '';
        more.hidden = !older;
    }

    async function load() {
        paintFolders();
        more.hidden = true;
        listBox.replaceChildren(h('div', { class: 'p-3 text-muted', text: 'Loading…' }));
        const r = await fetchFolder({ limit: PAGE });
        st.rows = r.messages; st.total = r.total;
        paintMore(r);
        paintFolders(); paintBlocked(); paintList(); paintReading();
    }

    async function loadMore() {
        more.disabled = true;
        try {
            const r = await fetchFolder({ limit: PAGE, offset: st.rows.length });
            const have = new Set(st.rows.map((m) => m.id));
            st.rows = st.rows.concat(r.messages.filter((m) => !have.has(m.id))); st.total = r.total;
            paintMore(r); paintList();
        } finally { more.disabled = false; }
    }

    const isBlocked = (email) => blocked.includes(String(email || '').trim().toLowerCase());

    /** The blocked addresses are listed above the Junk folder, so each can be unblocked even after its messages are deleted. */
    function paintBlocked() {
        blockedBox.replaceChildren(...(st.filter !== 'spam' || !blocked.length ? [] : [
            h('div', { class: 'text-muted mb-1', text: 'Blocked senders' }),
            ...blocked.map((email) => h('div', { class: 'd-flex align-items-center gap-2' }, h('span', { class: 'text-truncate', dir: 'ltr', text: email }),
                h('button', { type: 'button', class: 'btn btn-sm btn-link p-0 ms-auto', 'data-unblock': email, text: 'Unblock', onclick: () => guard(block)(email, false) }))),
        ]));
        blockedBox.hidden = !blockedBox.childNodes.length;
    }

    async function block(email, on, m) {
        if (on && !await askConfirm(`Block ${email}? This message and later ones from this address go to Junk, and you are not e-mailed about them.`, { confirmText: 'Block', danger: false })) return;
        try {
            blocked = info.blocked = (await api({ action: on ? 'block' : 'unblock', email })).blocked || [];
        } catch (e) {
            if (e.name === 'AuthError') throw e;
            toast(e.code === 'unknown-action' ? UPDATE : e.message, 'danger'); return;
        }
        toast(on ? 'Sender blocked' : 'Sender unblocked', 'success');
        if (on && m && m.status !== 'spam') await setStatus(m, 'spam');
        else { paintBlocked(); paintReading(); }
    }

    function snippet(m) { return (m.fields.message || '').replace(/\s+/g, ' ').slice(0, 110); }

    function paintList() {
        if (!st.rows.length) { listBox.replaceChildren(h('div', { class: 'p-4 text-center text-muted', text: st.q ? 'No messages match your search.' : 'Nothing here.' })); return; }
        listBox.replaceChildren(...st.rows.map((m) => {
            const unread = m.status === 'new';
            return h('button', { type: 'button', role: 'listitem', class: 'sjc-row' + (unread ? ' unread' : '') + (st.selected === m.id ? ' active' : ''), onclick: () => select(m) },
                avatar(m),
                h('span', { class: 'sjc-row-main' },
                    h('span', { class: 'sjc-row-top' }, h('span', { class: 'sjc-row-from', dir: 'auto', text: m.fields.name || m.fields.email || 'Anonymous' }), h('span', { class: 'sjc-row-date', text: fmtDate(m.ts) })),
                    m.fields.subject ? h('span', { class: 'sjc-row-subject', dir: 'auto', text: m.fields.subject }) : null,          // a form without a subject field: the message itself is the second line, no "(no subject)"
                    h('span', { class: 'sjc-row-snippet', dir: 'auto', text: snippet(m) }),
                    replied.has(m.id) ? h('span', { class: 'sjc-row-replied small text-success' }, icon('reply-fill'), h('span', { class: 'ms-1', text: 'Replied ' + fmtDate(new Date(replied.get(m.id)).toISOString()) })) : null,
                    m.status !== 'new' && m.status !== 'read' ? h('span', { class: 'badge text-bg-secondary mt-1 align-self-start', text: m.status }) : null));
        }));
    }

    async function setStatus(m, status) {
        await api({ action: 'setStatus', ids: [m.id], status });
        m.status = status;
        st.selected = null; mail.classList.remove('sjc-has-selection');
        await refresh();
    }

    async function select(m) {
        st.selected = m.id;
        mail.classList.add('sjc-has-selection');
        if (m.status === 'new') { m.status = 'read'; api({ action: 'setStatus', ids: [m.id], status: 'read' }).then(() => { counts.new = Math.max(0, (counts.new || 0) - 1); counts.read = (counts.read || 0) + 1; paintFolders(); }).catch(() => {}); }
        paintList(); paintReading();
    }

    function replyLink(m) {
        if (!m.fields.email) return null;
        const subj = 'Re: ' + (m.fields.subject || 'your message');
        const quoted = '\n\n---\n' + (m.fields.message || '').split('\n').map((l) => '> ' + l).join('\n');
        return 'mailto:' + encodeURIComponent(m.fields.email).replace('%40', '@') + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(quoted);
    }

    /** The answer is written here and sent by the owner's script (action channelReply): a mailto: link does nothing on a computer with no mail program set up. */
    function openReply(m) {
        const open = readingBox.querySelector('.sjc-reply textarea');
        if (open) { open.focus(); return; }
        const text = h('textarea', { class: 'form-control', rows: '6', maxlength: '2000', dir: 'auto', 'aria-label': 'Your reply', placeholder: 'Write your reply…' });
        const error = h('div', { class: 'text-danger small', role: 'alert' });
        const send = h('button', { type: 'button', class: 'btn btn-sm btn-primary', 'data-send': '', text: 'Send reply' });
        const box = h('div', { class: 'sjc-reply mb-3' },
            h('div', { class: 'small text-muted mb-1', text: 'To: ' + m.fields.email }), text, error,
            h('div', { class: 'd-flex gap-2 mt-2' }, send, h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', text: 'Cancel', onclick: () => box.remove() })));
        send.addEventListener('click', async () => {
            const value = text.value.trim();
            if (!value) { text.focus(); return; }
            send.disabled = true; error.textContent = '';
            try {
                await api({ action: 'channelReply', ref: m.id, text: value });
                box.remove(); toast('Reply sent', 'success');
                replied.set(m.id, Date.now()); paintFolders(); paintList(); await paintThread(m);
            } catch (e) {
                if (e.name === 'AuthError') { ctx.expired?.(); return; }
                send.disabled = false;
                error.textContent = e.code === 'mail-failed' ? 'The e-mail was not sent. Check the address, and your daily Google e-mail limit.'
                    : e.code === 'unknown-action' ? UPDATE
                    : e.message;
            }
        });
        readingBox.querySelector('.sjc-message').append(box);
        text.focus();
    }

    /** A signature value is stroke data (numbers): the picture is built here from the checked numbers and shown through <img>, never as markup. */
    function signatureRow(k, v) {
        const r = sig.validate(v);
        if (!r.ok) return h('div', { class: 'sjc-kv' }, h('span', { class: 'sjc-k', text: k }), h('span', { class: 'text-danger', text: 'Signature could not be read' }));
        const body = r.clean.t
            ? h('span', { class: 'fw-semibold fst-italic', dir: 'auto', text: `${r.clean.t}  (typed)` })
            : h('img', { src: sig.dataUri(sig.svg(r.clean)), alt: 'Signature', class: 'border rounded bg-white p-1', style: { maxWidth: '100%', maxHeight: '160px' } });
        return h('div', { class: 'sjc-kv' }, h('span', { class: 'sjc-k', text: k }), h('div', { style: { minWidth: '0', flex: '1' } }, body));
    }

    const tool = (ic, label, props = {}) => h(props.href ? 'a' : 'button', { class: 'sjc-tool' + (props.danger ? ' sjc-tool-danger' : ''), type: props.href ? null : 'button', ...props, danger: null }, icon(ic), h('span', { text: label }));

    function paintReading() {
        const m = st.rows.find((x) => x.id === st.selected);
        if (!m) { readingBox.replaceChildren(h('div', { class: 'sjc-empty' }, icon('envelope-open'), h('div', { text: 'Select a message to read it' }))); return; }
        const f = m.fields;
        const wa = (f.phone || '').replace(/[^\d]/g, '');
        const kv = (k, v) => v ? h('div', { class: 'sjc-kv' }, h('span', { class: 'sjc-k', text: k }), h('span', { dir: 'auto', text: v })) : null;
        const details = [kv('Phone', f.phone), ...Object.entries(m.extra || {}).map(([k, v]) => (sig.looksLikeSignature(v) ? signatureRow(k, v) : kv(k, v))),
            kv('Form', f.source), kv('Page', f.page), kv('Language', f.lang), kv('Consent', f.consent)].filter(Boolean);
        readingBox.replaceChildren(
            h('div', { class: 'sjc-toolbar' },
                h('button', { type: 'button', class: 'sjc-tool sjc-back', onclick: () => { mail.classList.remove('sjc-has-selection'); st.selected = null; paintList(); } }, icon('arrow-left'), h('span', { text: 'Back' })),
                f.email ? tool('reply', 'Reply', { class: 'sjc-tool sjc-tool-primary', 'data-reply': '', onclick: () => openReply(m) }) : null,
                f.email ? tool('box-arrow-up-right', 'Mail app', { href: replyLink(m), title: 'Write the answer in your own mail program' }) : null,
                wa ? tool('whatsapp', 'WhatsApp', { href: 'https://wa.me/' + wa, target: '_blank', rel: 'noopener' }) : null,
                m.status === 'read' || m.status === 'archived' ? tool('envelope', 'Mark unread', { onclick: () => guard(setStatus)(m, 'new') }) : null,
                m.status !== 'archived' ? tool('archive', 'Archive', { onclick: () => guard(setStatus)(m, 'archived') }) : null,
                m.status !== 'spam' ? tool('slash-circle', 'Junk', { onclick: () => guard(setStatus)(m, 'spam') }) : tool('check2-circle', 'Not junk', { onclick: () => guard(setStatus)(m, 'read') }),
                f.email ? tool(isBlocked(f.email) ? 'person-check' : 'person-x', isBlocked(f.email) ? 'Unblock sender' : 'Block sender', { 'data-block': '', onclick: () => guard(block)(f.email.trim().toLowerCase(), !isBlocked(f.email), m) }) : null,
                tool('trash', 'Delete', { danger: true, onclick: guard(async () => {
                    if (!await askConfirm('Delete this message permanently? It is removed from your Google Form too.', { confirmText: 'Delete' })) return;
                    await api({ action: 'delete', ids: [m.id] }); replied.delete(m.id); st.selected = null; mail.classList.remove('sjc-has-selection'); toast('Deleted', 'success'); await refresh();
                }) })),
            h('div', { class: 'sjc-message' },
                h('h2', { class: 'sjc-subject', dir: 'auto', text: f.subject || 'Message from ' + (f.name || f.email || 'a visitor') }),
                h('div', { class: 'sjc-sender' }, avatar(m, true),
                    h('div', { class: 'sjc-sender-text' },
                        h('div', { class: 'fw-semibold', dir: 'auto', text: f.name || 'Anonymous' }),
                        f.email ? h('a', { class: 'small', href: 'mailto:' + encodeURIComponent(f.email).replace('%40', '@'), text: f.email }) : null,
                        h('div', { class: 'small text-muted', text: fmtDate(m.ts) })),
                    h('span', { class: 'badge text-bg-light border ms-auto align-self-start', text: m.status })),
                h('div', { class: 'sjc-body', dir: 'auto', text: f.message || '' }),
                h('div', { class: 'sjc-thread' }),
                details.length ? h('div', { class: 'sjc-details' }, h('div', { class: 'sjc-details-title', text: 'Form details' }), ...details) : null));
        paintThread(m);
    }

    /** The replies already sent, shown under the visitor's message (the script keeps the latest four of each). */
    async function paintThread(m) {
        let list;
        try { list = (await api({ action: 'channelMessages', ref: m.id })).messages || []; }
        catch (e) { if (e.name === 'AuthError') ctx.expired?.(); return; }
        const box = st.selected === m.id && readingBox.querySelector('.sjc-thread');
        if (!box) return;                   // another message was opened meanwhile
        box.replaceChildren(...list.filter((x) => x.from === 'agent').map((x) => h('div', { class: 'sjc-sent' },
            h('div', { class: 'small text-muted mb-1' }, icon('reply-fill'), h('span', { class: 'ms-1', text: `You replied · ${fmtDate(new Date(x.ts).toISOString())}${x.by ? ' · ' + x.by : ''}` })),
            h('div', { class: 'sjc-sent-text', dir: 'auto', text: x.text }))));
    }

    async function exportCsv() {
        try {
            const rows = []; let all = 0;
            for (let offset = 0; offset < 10000; offset += 200) {
                const r = await fetchFolder({ limit: 200, offset });
                rows.push(...r.messages); all = r.total;
                if (offset + 200 >= r.total) break;
            }
            const head = ['date', 'status', 'form', 'name', 'email', 'phone', 'subject', 'message', 'extra', 'page', 'language', 'consent'];
            const lines = [head.join(',')].concat(rows.map((m) => [m.ts, m.status, m.fields.source, m.fields.name, m.fields.email, m.fields.phone, m.fields.subject, m.fields.message,
                Object.entries(m.extra || {}).map(([k, v]) => `${k}: ${sig.looksLikeSignature(v) ? (sig.validate(v).clean?.t ? 'typed signature ' + sig.validate(v).clean.t : '[handwritten signature]') : v}`).join('; '), m.fields.page, m.fields.lang, m.fields.consent].map(csvCell).join(',')));
            download(`messages_${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');   // BOM: Arabic opens correctly in Excel
            toast(rows.length < all ? `${rows.length} of ${all} messages exported: the file is incomplete.` : `${rows.length} messages exported`, rows.length < all ? 'warning' : 'success');
        } catch (e) { if (e.name === 'AuthError') { ctx.expired?.(); return; } toast(e.message, 'danger'); }
    }

    paintFolders();
    await load();
}
