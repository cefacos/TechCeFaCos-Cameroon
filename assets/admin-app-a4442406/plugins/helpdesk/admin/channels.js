/**
 * channels.js — the window is the go-between (design/helpdesk-hub.md §2): it asks every connected channel what changed, hands the answers to the hub script,
 * and sends answers and status changes back through the channel. The hub script never calls a channel.
 * A channel is "connected" when its plugin is installed (its web app is in boot.siblings) — nothing else to switch on.
 */
import { createApi } from './api.js';

export const CHANNELS = { livechat: 'Live Chat', contact: 'Contact' };

/**
 * The owner's window tells each channel where this hub is and the secret they share, so a channel can hand over a NEW conversation at once (a customer then sees it in
 * /portal/ without an administrator opening the Helpdesk). Done every time the owner opens the Helpdesk: it is one small call per channel, and it keeps the link right after
 * either side is reinstalled. A channel that does not know the action yet (older script) or does not answer is simply skipped. Returns the ids that were linked.
 */
export async function linkChannels({ channels, hubUrl, secret }) {
    if (!hubUrl || !secret) return [];
    const done = await Promise.all((channels || []).map(async (ch) => {
        try { const r = await ch.call({ action: 'linkHelpdesk', url: hubUrl, secret }); return r && r.ok ? ch.id : ''; } catch (_) { return ''; }
    }));
    return done.filter(Boolean);
}

/** Hub status → the three states a channel understands. */
export const toChannelStatus = (s) => (s === 'solved' ? 'archived' : s === 'spam' ? 'spam' : 'open');

const store = {
    get: (k) => { try { return Number(localStorage.getItem(k)) || 0; } catch (_) { return 0; } },
    set: (k, v) => { try { localStorage.setItem(k, String(v)); } catch (_) { /* private mode */ } },
};

/** [{id, name, call(body)}] for every installed channel plugin. `getToken` gives the signed-in Google token. */
export function channelClients(boot, getToken) {
    return (boot.siblings || []).filter((p) => CHANNELS[p.id] && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(p.webAppUrl || ''))
        .map((p) => ({ id: p.id, name: CHANNELS[p.id], call: createApi(p.webAppUrl, getToken, p.id) }));
}

/**
 * One round: every channel's conversations (changed since the last round) go to the hub. Returns { result, counts, present, failed }.
 * A channel that does not answer is reported in `failed` and (not being "present") its tickets are marked as gone, until it answers again.
 */
export async function syncAll(ctx) {
    const answers = await Promise.all(ctx.channels.map(async (ch) => {
        const key = `sjh-since-${ch.id}`;
        const since = ctx.full ? 0 : Math.max(0, store.get(key) - 60000);
        const started = Date.now();
        try {
            let r = await ch.call({ action: 'channelList', since, limit: 300 });
            const items = [...(r.items || [])];
            while (Number(r.total) > items.length && (r.items || []).length && items.length < 5000) {          // older conversations beyond the first batch
                r = await ch.call({ action: 'channelList', since, limit: 300, offset: items.length });
                items.push(...(r.items || []));
            }
            return { id: ch.id, name: ch.name, items, ok: true, key, started };          // the cursor moves only after the hub has really imported them
        } catch (e) {
            if (e.name === 'AuthError') throw e;
            return { id: ch.id, name: ch.name, items: [], ok: false, error: e.message };
        }
    }));
    const present = answers.filter((a) => a.ok).map((a) => a.id);
    const r = await ctx.api({ action: 'sync', channels: answers.filter((a) => a.ok).map((a) => ({ id: a.id, items: a.items })), present });
    answers.filter((a) => a.ok).forEach((a) => store.set(a.key, a.started));
    return { result: r.result, counts: r.counts, present, failed: answers.filter((a) => !a.ok) };
}

/** The conversation as plain text for the transcript kept when a ticket is solved. */
export function transcriptText(messages, customerName) {
    return (messages || []).map((m) => `${m.from === 'agent' ? (m.by || 'Agent') : (customerName || 'Customer')}: ${m.text}`).join('\n');
}
