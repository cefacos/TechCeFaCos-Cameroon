/** tickets.js — the ticket list and the conversation: filters, search, reply through the ticket's channel, saved replies, status, assignee, notes, customer card. */
import { h, toast, csvCell, download, fmtDate } from './dom.js';
import { CHANNELS, toChannelStatus, transcriptText } from './channels.js';

const FILTERS = [['open', 'Open'], ['mine', 'Mine'], ['unassigned', 'Unassigned'], ['waiting', 'Waiting'], ['solved', 'Solved'], ['spam', 'Spam'], ['all', 'All']];
const WORDS = { new: 'New', open: 'Open', waiting: 'Waiting for customer', solved: 'Solved', spam: 'Spam' };
const BADGE = { new: 'primary', open: 'info', waiting: 'warning', solved: 'success', spam: 'danger' };
export const when = (ms) => (ms ? fmtDate(new Date(ms).toISOString()) : '');
const ago = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
const countOf = (counts, f) => (f === 'open' ? (counts.new || 0) + (counts.open || 0) : counts[f] || 0);

/** An agent's own display name (set in Settings → My settings), else their address. */
export const agentName = (ctx, email) => ((ctx.info.names || {})[String(email || '').toLowerCase()]) || email || '';

export function statusWord(ctx, status, lang = 'en') {
    const w = (ctx.info.settings.statusWords || {})[status];
    return (w && (w[lang] || w.en)) || WORDS[status] || status;
}

export async function ticketsView(root, ctx) {
    const { api } = ctx;
    const st = { filter: 'open', q: '', channel: '', rows: [], total: 0, key: '', detail: null, replies: [], busy: false };
    const chips = h('div', { class: 'd-flex flex-wrap gap-1 mb-2' });
    const search = h('input', { class: 'form-control form-control-sm', type: 'search', placeholder: 'Search tickets…', 'aria-label': 'Search tickets',
        onkeydown: (e) => { if (e.key === 'Enter') { st.q = e.target.value.trim(); load(); } } });
    const chSel = h('select', { class: 'form-select form-select-sm', style: { width: 'auto' }, 'aria-label': 'Channel', onchange: (e) => { st.channel = e.target.value; load(); } },
        h('option', { value: '', text: 'All channels' }), ctx.channels.map((c) => h('option', { value: c.id, text: c.name })));
    const note = h('div', { class: 'small text-muted' });
    const list = h('div', { class: 'sjh-list', role: 'list' });
    const detail = h('section', { class: 'sjh-detail', 'aria-live': 'polite' });
    const root2 = h('div', { class: 'sjh-tickets' + (st.key ? ' has-detail' : '') },
        h('div', { class: 'sjh-listpane' }, chips, h('div', { class: 'd-flex gap-2 mb-2' }, search, ctx.channels.length > 1 ? chSel : null,
            h('button', { class: 'btn btn-sm btn-outline-secondary', type: 'button', title: 'Download as CSV', 'aria-label': 'Download as CSV', onclick: exportCsv }, h('i', { class: 'bi bi-download' }))), note, list),
        detail);
    root.replaceChildren(root2);

    function paintChips() {
        const counts = ctx.counts || ctx.info.counts || {};
        chips.replaceChildren(...FILTERS.map(([key, label]) => h('button', { type: 'button', class: 'btn btn-sm ' + (st.filter === key ? 'btn-primary' : 'btn-outline-secondary'), onclick: () => { st.filter = key; load(); } },
            label, h('span', { class: 'badge text-bg-light ms-1', text: String(countOf(counts, key)) }))));
        note.textContent = ctx.failed && ctx.failed.length ? `${ctx.failed.map((f) => f.name).join(', ')} did not answer: its tickets are shown as they were.` : (ctx.channels.length ? '' : 'No channel is connected yet: install Live Chat or Contact and its conversations appear here.');
    }

    async function load() {
        paintChips();
        const r = await api({ action: 'listTickets', filter: st.filter, q: st.q, channel: st.channel, limit: 100 });
        st.rows = r.tickets; st.total = r.total;
        paintList();
    }

    /** The next 100 older tickets of the same filter and search, added under the list. */
    async function loadMore(btn) {
        btn.disabled = true;
        try {
            const r = await api({ action: 'listTickets', filter: st.filter, q: st.q, channel: st.channel, limit: 100, offset: st.rows.length });
            const seen = new Set(st.rows.map((t) => t.key));
            st.rows = st.rows.concat((r.tickets || []).filter((t) => !seen.has(t.key))); st.total = r.total;
            paintList();
        } catch (_) { btn.disabled = false; btn.textContent = 'Could not load more. Try again'; }
    }

    function paintList() {
        if (!st.rows.length) { list.replaceChildren(h('div', { class: 'text-center text-muted p-4', text: st.q ? 'No tickets match your search.' : 'Nothing here.' })); return; }
        list.replaceChildren(...st.rows.map((t) => h('button', { type: 'button', class: 'sjh-row' + (t.key === st.key ? ' active' : ''), role: 'listitem', onclick: () => openTicket(t.key) },
            h('div', { class: 'd-flex justify-content-between gap-2' },
                h('strong', { class: 'sjh-row-from', dir: 'auto', text: (t.customer && (t.customer.name || t.customer.email)) || t.subject || t.ref }),
                h('span', { class: 'small text-muted text-nowrap', text: ago(t.updated) })),
            h('div', { class: 'small text-truncate', dir: 'auto', text: t.subject }),
            h('div', { class: 'small text-muted text-truncate', dir: 'auto', text: t.last }),
            h('div', { class: 'd-flex gap-1 flex-wrap mt-1' },
                h('span', { class: 'badge text-bg-' + (BADGE[t.status] || 'secondary'), text: statusWord(ctx, t.status) }),
                h('span', { class: 'badge text-bg-light', text: CHANNELS[t.channel] || t.channel }),
                t.priority === 'high' ? h('span', { class: 'badge text-bg-danger', text: 'High' }) : null,
                t.gone ? h('span', { class: 'badge text-bg-secondary', text: 'Channel removed' }) : null,
                t.assignee ? h('span', { class: 'badge text-bg-light', text: t.assignee.split('@')[0] }) : null))));
        if (st.total > st.rows.length) list.append(h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary w-100 mt-2', text: `Show older tickets (${st.rows.length} of ${st.total})`, onclick: (e) => loadMore(e.currentTarget) }));
    }

    async function openTicket(key) {
        st.key = key; root2.classList.add('has-detail'); paintList();
        detail.replaceChildren(h('p', { class: 'text-muted p-3', text: 'Loading…' }));
        const [hub, replies] = await Promise.all([api({ action: 'getTicket', key }), st.replies.length ? Promise.resolve(null) : api({ action: 'listReplies' })]);
        if (replies) st.replies = replies.replies;
        const ch = ctx.channels.find((c) => c.id === hub.ticket.channel);
        let messages = [], channelNote = '';
        if (ch && !hub.ticket.gone) {
            try { messages = (await ch.call({ action: 'channelMessages', ref: hub.ticket.ref })).messages; if (hub.ticket.status === 'new') await mark(hub.ticket, 'open', { quiet: true }); }
            catch (e) { if (e.name === 'AuthError') throw e; channelNote = 'The conversation could not be loaded from ' + ch.name + ' (' + e.message + ').'; }
        } else channelNote = 'This conversation lives in a plugin that is not connected any more. You can read the saved transcript, add notes, close or delete it, but not answer it.';
        if (st.key !== key) return;                                                   // another ticket was opened while this one was loading: do not paint over it
        st.detail = { ...hub, messages, channelNote, ch };
        paintDetail();
    }

    /** Hub status change + keep the channel in step. */
    async function mark(t, status, { quiet = false, transcript } = {}) {
        const ch = ctx.channels.find((c) => c.id === t.channel);
        const r = await api({ action: 'updateTicket', key: t.key, status, ...(transcript ? { transcript } : {}) });
        if (ch && !t.gone) { try { await ch.call({ action: 'channelStatus', refs: [t.ref], status: toChannelStatus(status) }); } catch (e) { if (e.name === 'AuthError') throw e; if (!quiet) toast(`${ch.name} could not be updated: ${e.message}`, 'warning'); } }
        if (st.detail && st.detail.ticket.key === t.key) st.detail.ticket = r.ticket;
        if (!quiet) { await refreshCounts(); await load(); paintDetail(); }
        return r.ticket;
    }
    async function refreshCounts() { try { const i = await api({ action: 'info' }); ctx.counts = i.counts; ctx.info.counts = i.counts; paintChips(); } catch (e) { if (e.name === 'AuthError') throw e; } }
    const guard = (fn) => async (...a) => { if (st.busy) return; st.busy = true; try { await fn(...a); } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); } finally { st.busy = false; } };

    function paintDetail() {
        const d = st.detail; if (!d) { detail.replaceChildren(h('div', { class: 'text-center text-muted p-5', text: 'Choose a ticket.' })); return; }
        const t = d.ticket, c = d.customer;
        const box = h('textarea', { class: 'form-control', rows: 3, maxlength: 2000, placeholder: d.ch && !t.gone ? `Reply through ${d.ch.name}…` : 'This ticket cannot be answered', disabled: !d.ch || t.gone, 'aria-label': 'Reply', dir: 'auto' });
        const pick = h('select', { class: 'form-select form-select-sm', style: { width: 'auto', maxWidth: '12rem' }, 'aria-label': 'Saved replies', disabled: !st.replies.length, onchange: (e) => { const r = st.replies.find((x) => x.id === e.target.value); if (r) { box.value = (t.lang === 'ar' ? r.ar || r.en : r.en || r.ar); box.focus(); } e.target.value = ''; } },
            h('option', { value: '', text: st.replies.length ? 'Saved replies…' : 'No saved replies' }), st.replies.map((r) => h('option', { value: r.id, text: r.title })));
        const send = guard(async () => {
            let text = box.value.trim(); if (!text) return;
            const sig = ctx.info.me && ctx.info.me.signature; if (sig) text += '\n\n' + sig;          // the agent's own signature (Settings → My settings)
            await d.ch.call({ action: 'channelReply', ref: t.ref, text });
            box.value = '';          // delivered: the draft must not be sent a second time by a retry
            try { const r = await api({ action: 'recordReply', key: t.key, text }); d.ticket = r.ticket; }
            catch (e) { if (e.name === 'AuthError') throw e; toast('The reply was sent, but it could not be added to the ticket history. Do not send it again.', 'warning'); }
            d.messages = (await d.ch.call({ action: 'channelMessages', ref: t.ref })).messages;
            await refreshCounts(); await load(); paintDetail(); toast('Sent', 'success');
        });
        const solve = guard(async () => { await mark(t, 'solved', { transcript: transcriptText(d.messages, c && (c.name || c.email)) }); toast('Marked solved', 'success'); });
        const act = (status, msg) => guard(async () => { await mark(t, status); toast(msg, 'success'); });
        const select = (opts, cur, onChange, label) => h('select', { class: 'form-select form-select-sm', 'aria-label': label, onchange: (e) => onChange(e.target.value) }, opts.map(([v, l]) => h('option', { value: v, selected: v === cur, text: l })));
        const patch = guard(async (body) => { const r = await api({ action: 'updateTicket', key: t.key, ...body }); d.ticket = r.ticket; await load(); paintDetail(); });
        const noteBox = h('textarea', { class: 'form-control form-control-sm', rows: 2, maxlength: 2000, placeholder: 'A private note for your team', 'aria-label': 'Note' });
        const addNote = guard(async () => { const text = noteBox.value.trim(); if (!text) return; const r = await api({ action: 'addNote', target: 'ticket:' + t.key, text }); d.notes.push(r.note); noteBox.value = ''; paintDetail(); });

        detail.replaceChildren(
            h('div', { class: 'sjh-dhead' },
                h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary sjh-back', onclick: () => { st.key = ''; root2.classList.remove('has-detail'); paintList(); } }, h('i', { class: 'bi bi-arrow-left' }), ' Back'),
                h('div', { class: 'flex-grow-1 min-w-0' }, h('h5', { class: 'mb-0 text-truncate', dir: 'auto', text: t.subject || t.ref }),
                    h('div', { class: 'small text-muted' }, `${CHANNELS[t.channel] || t.channel} · ${when(t.firstAt)}`, t.page && /^https?:\/\//.test(t.page) ? [' · ', h('a', { href: t.page, target: '_blank', rel: 'noopener', text: 'page' })] : null))),
            h('div', { class: 'd-flex flex-wrap gap-2 align-items-center my-2' },
                h('span', { class: 'badge text-bg-' + (BADGE[t.status] || 'secondary'), text: statusWord(ctx, t.status) }),
                t.status !== 'solved' ? h('button', { type: 'button', class: 'btn btn-sm btn-success', onclick: solve }, h('i', { class: 'bi bi-check2-circle me-1' }), 'Solve') : h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', onclick: act('open', 'Reopened') }, 'Reopen'),
                t.status !== 'spam' ? h('button', { type: 'button', class: 'btn btn-sm btn-outline-danger', onclick: act('spam', 'Marked as spam') }, 'Spam') : h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', onclick: act('open', 'Moved back') }, 'Not spam'),
                select([['', 'Unassigned'], ...ctx.agents.map((a) => [a, a === ctx.email ? 'Me (' + a + ')' : a])], t.assignee, (v) => patch({ assignee: v }), 'Assignee'),
                select([['low', 'Low'], ['normal', 'Normal'], ['high', 'High']], t.priority, (v) => patch({ priority: v }), 'Priority')),
            h('div', { class: 'small text-muted mb-2' }, c ? [h('i', { class: 'bi bi-person me-1' }), c.name || '', ' ', c.email ? h('a', { href: 'mailto:' + c.email, text: c.email }) : null, c.phone ? ' · ' + c.phone : ''] : 'No e-mail address yet: the visitor has not given one.',
                t.firstResponseMin != null ? ` · first answer after ${t.firstResponseMin} min` + (t.firstResponseMin > ctx.info.settings.firstResponseMinutes ? ' (slower than your target)' : '') : ''),
            d.channelNote ? h('div', { class: 'alert alert-secondary small', text: d.channelNote }) : '',     // '' not null: replaceChildren(null) would print the word "null"
            h('div', { class: 'sjh-thread', role: 'log' }, d.messages.length ? d.messages.map((m) => h('div', { class: 'sjh-msg sjh-' + m.from },
                h('div', { class: 'sjh-bubble', dir: 'auto', text: m.text }), h('div', { class: 'small text-muted', text: `${m.from === 'agent' ? (agentName(ctx, m.by) || 'Agent') : 'Customer'} · ${when(m.ts)}` })))
                : (d.transcript ? [h('div', { class: 'small text-muted mb-1', text: 'Saved transcript' }), h('pre', { class: 'sjh-transcript', dir: 'auto', text: d.transcript })] : h('div', { class: 'text-muted small', text: 'No messages to show.' }))),
            h('div', { class: 'sjh-reply' }, box, h('div', { class: 'd-flex gap-2 align-items-center mt-2' }, pick, h('button', { type: 'button', class: 'btn btn-primary btn-sm ms-auto', disabled: !d.ch || t.gone, onclick: send }, h('i', { class: 'bi bi-send me-1' }), 'Send'))),
            h('div', { class: 'sjh-notes mt-3' }, h('div', { class: 'small fw-semibold mb-1', text: 'Notes (only your team sees these)' }),
                d.notes.map((n) => h('div', { class: 'sjh-note' }, h('div', { dir: 'auto', style: { whiteSpace: 'pre-wrap' }, text: n.text }), h('div', { class: 'small text-muted', text: `${agentName(ctx, n.by)} · ${when(n.ts)}` }))),
                noteBox, h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary mt-1', onclick: addNote, text: 'Add note' })),
            h('div', { class: 'mt-3' }, h('label', { class: 'small text-muted', for: 'sjh-tags' }, 'Tags'), h('input', { id: 'sjh-tags', class: 'form-control form-control-sm', value: t.tags, placeholder: 'vip, refund', onchange: (e) => patch({ tags: e.target.value }) })));
    }

    async function exportCsv() {
        try {
            const rows = [];
            for (let offset = 0; offset < 5000; offset += 200) { const r = await api({ action: 'listTickets', filter: st.filter, q: st.q, channel: st.channel, limit: 200, offset }); rows.push(...r.tickets); if (offset + 200 >= r.total) break; }
            const head = ['ticket', 'channel', 'status', 'priority', 'assignee', 'customer', 'email', 'subject', 'last message', 'tags', 'first at', 'updated', 'first response (min)', 'solved at'];
            const iso = (ms) => (ms ? new Date(ms).toISOString() : '');
            const lines = [head.join(',')].concat(rows.map((t) => [t.key, t.channel, t.status, t.priority, t.assignee, t.customer && t.customer.name, t.customer && t.customer.email, t.subject, t.last, t.tags, iso(t.firstAt), iso(t.updated), t.firstResponseMin, iso(t.solvedAt)].map(csvCell).join(',')));
            download(`tickets_${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
            toast(`${rows.length} tickets exported`, 'success');
        } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); }
    }

    // a finished sync round repaints the list, and the open conversation when it has news
    ctx.listeners.add(async () => {
        try {
            await load();
            const t = st.detail && st.detail.ticket, row = st.rows.find((r) => t && r.key === t.key);
            if (row && row.updated > t.updated && !st.busy) await openTicket(t.key);
        } catch (_) { /* the next round tries again */ }
    });

    paintDetail();
    await load();
}
