/** moderation.js — comments as mail: folders (Waiting, Published, Junk, Reported, All) | list | reading pane. */
import { h, toast, fmtDate } from '../../contact/admin/dom.js';
import { askConfirm } from '../../contact/admin/dialog.js';

const FOLDERS = [['pending', 'Waiting', 'hourglass-split'], ['approved', 'Published', 'check2-circle'], ['spam', 'Junk', 'slash-circle'], ['reports', 'Reported', 'flag'], ['reactions', 'Reactions', 'emoji-smile'], ['all', 'All comments', 'collection']];
const icon = (name) => h('i', { class: 'bi bi-' + name });
const REACTION = { like: ['👍', 'Like'], love: ['❤️', 'Love'], haha: ['😂', 'Haha'], wow: ['😮', 'Wow'], sad: ['😢', 'Sad'], angry: ['😡', 'Angry'] };
const rid = (x) => [x.targetType, x.targetId, x.visitorId].join('\n');
const tag = (id) => String(id || '').slice(0, 8);

function avatar(name, big) {
    const s = (name || '?').trim();
    let hash = 0; for (const c of s) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
    return h('span', { class: 'sjc-avatar' + (big ? ' sjc-avatar-lg' : ''), style: { background: `hsl(${hash % 360} 45% 42%)` }, 'aria-hidden': 'true', text: (Array.from(s)[0] || '?').toUpperCase() });
}

export async function moderationView(root, ctx) {
    const { api, info } = ctx;
    const st = { filter: info.counts?.pending ? 'pending' : 'approved', q: '', rows: [], total: 0, selected: null, rview: 'active', rtype: '' };
    let counts = info.counts || {};
    const PAGE = 100;
    /** Everything started by a click: a failure is said, an ended sign-in asks again. Nothing stays on “Loading…”. */
    const guard = (fn) => async (...args) => {
        try { return await fn(...args); } catch (e) {
            if (e.name === 'AuthError') { ctx.expired?.(); return; }
            toast(e.message, 'danger');
            if (listBox.textContent === 'Loading…') listBox.replaceChildren(h('div', { class: 'p-3 text-danger', role: 'alert', text: e.message }));
        }
    };

    const foldersBox = h('nav', { class: 'sjc-folders', 'aria-label': 'Folders' });
    const search = h('input', { class: 'form-control form-control-sm', type: 'search', placeholder: 'Search comments…', 'aria-label': 'Search comments',
        onkeydown: (e) => { if (e.key === 'Enter') { st.q = e.target.value.trim(); guard(load)(); } } });
    const more = h('button', { type: 'button', class: 'btn btn-sm btn-link', 'data-more': '', text: 'Show older comments', onclick: () => guard(loadMore)() });
    const listBox = h('div', { class: 'sjc-list', role: 'list' });
    const note = h('div', { class: 'sjc-note small text-muted' });
    const readingBox = h('section', { class: 'sjc-reading', 'aria-live': 'polite' });
    const title = h('div', { class: 'sjc-listtitle fw-semibold' });
    const rbar = h('div', { class: 'sjc-searchbar d-flex flex-wrap gap-1 align-items-center', hidden: true });
    const mail = h('div', { class: 'sjc-mail' }, foldersBox,
        h('section', { class: 'sjc-listpane' },
            h('div', { class: 'sjc-listbar' }, title, h('div', { class: 'ms-auto' }, h('button', { type: 'button', class: 'btn btn-sm btn-light', title: 'Refresh', 'aria-label': 'Refresh', onclick: () => guard(refresh)() }, icon('arrow-clockwise')))),
            h('div', { class: 'sjc-searchbar' }, search), rbar, note, listBox, more),
        readingBox);
    root.replaceChildren(mail);

    function paintFolders() {
        title.textContent = (FOLDERS.find(([k]) => k === st.filter) || FOLDERS[0])[1];
        paintReactionBar();
        foldersBox.replaceChildren(
            h('div', { class: 'sjc-folders-head', text: 'Comments' }),
            ...FOLDERS.map(([key, text, ic]) => {
                const n = key === 'all' ? (counts.total || 0) : (counts[key] || 0);
                return h('button', { type: 'button', 'data-folder': key === 'pending' ? 'new' : key === 'spam' ? 'spam' : key, class: 'sjc-folder' + (st.filter === key ? ' active' : ''), onclick: () => { st.filter = key; st.selected = null; mail.classList.remove('sjc-has-selection'); guard(load)(); } },
                    icon(ic), h('span', { class: 'sjc-folder-name', text }), n ? h('span', { class: 'sjc-count' + (key === 'pending' || key === 'reports' ? ' sjc-count-new' : ''), text: String(n) }) : null);
            }),
            h('div', { class: 'sjc-folders-spacer' }),
            info.owner ? h('button', { type: 'button', class: 'sjc-folder', onclick: () => ctx.go('settings') }, icon('gear'), h('span', { class: 'sjc-folder-name', text: 'Settings' })) : '',        // site-wide settings are the owner's
            info.email ? h('div', { class: 'sjc-folders-foot small text-muted', text: info.email }) : null);
    }

    async function refresh(silent = false) {
        try { const i = await api({ action: 'info' }); counts = i.counts; } catch (e) { if (e.name === 'AuthError') throw e; }
        await load(silent);
    }

    /** A report is shown as a row about its comment; everything else is a comment row. */
    const asRow = (r) => (st.filter === 'reports'
        ? { id: r.id, reportId: r.id, commentId: r.commentId, author: r.commentAuthor, comment: r.commentText, articleId: r.articleId, timestamp: r.timestamp, status: r.commentDeleted ? 'deleted' : 'reported', reason: r.reason }
        : r);

    async function load(silent = false) {
        paintFolders();
        if (!silent) { more.hidden = true; listBox.replaceChildren(h('div', { class: 'p-3 text-muted', text: 'Loading…' })); }
        if (st.filter === 'reactions') {
            await loadReactions();
        } else if (st.filter === 'reports') {
            const r = await api({ action: 'reports' });
            const q = st.q.toLowerCase();
            st.rows = r.reports.filter((x) => !q || (x.commentText + ' ' + x.commentAuthor).toLowerCase().includes(q)).map(asRow);
            st.total = st.rows.length;
        } else {
            const r = await api({ action: 'list', status: st.filter, q: st.q, limit: PAGE });
            st.rows = r.comments; st.total = r.total;
            if (!st.q) { counts[st.filter === 'all' ? 'total' : st.filter] = r.total; paintFolders(); }          // the list just counted this folder: the number beside it is never older than the list
        }
        paintMore(); paintList(); paintReading();
    }

    function paintMore() {
        const older = st.filter !== 'reports' && !(st.filter === 'reactions' && st.rview === 'blocked') && st.total > st.rows.length;
        note.textContent = older ? `Showing the latest ${st.rows.length} of ${st.total}.` : '';
        more.hidden = !older;
    }

    async function loadMore() {
        more.disabled = true;
        try {
            const r = st.filter === 'reactions'
                ? await api({ action: 'reactions', status: st.rview, type: st.rtype, q: st.q, limit: PAGE, offset: st.rows.length })
                : await api({ action: 'list', status: st.filter, q: st.q, limit: PAGE, offset: st.rows.length });
            const more1 = st.filter === 'reactions' ? r.reactions.map((x) => ({ ...x, id: rid(x), kind: 'reaction' })) : r.comments;
            const have = new Set(st.rows.map((c) => c.id));
            st.rows = st.rows.concat(more1.filter((c) => !have.has(c.id))); st.total = r.total;
            paintMore(); paintList();
        } finally { more.disabled = false; }
    }

    function paintList() {
        if (st.filter === 'reactions') { paintReactionList(); return; }
        if (!st.rows.length) { listBox.replaceChildren(h('div', { class: 'p-4 text-center text-muted', text: st.q ? 'Nothing matches your search.' : 'Nothing here.' })); return; }
        listBox.replaceChildren(...st.rows.map((c) => h('button', { type: 'button', role: 'listitem', class: 'sjc-row' + (c.status === 'pending' ? ' unread' : '') + (st.selected === c.id ? ' active' : ''), onclick: () => { st.selected = c.id; mail.classList.add('sjc-has-selection'); paintList(); paintReading(); } },
            avatar(c.author),
            h('span', { class: 'sjc-row-main' },
                h('span', { class: 'sjc-row-top' }, h('span', { class: 'sjc-row-from', dir: 'auto', text: (c.parentId ? '↳ ' : '') + c.author }), h('span', { class: 'sjc-row-date', text: fmtDate(c.timestamp) })),
                h('span', { class: 'sjc-row-subject', dir: 'auto', text: (c.comment || '').replace(/\s+/g, ' ').slice(0, 110) }),
                h('span', { class: 'sjc-row-snippet', text: c.articleId }),
                st.filter === 'all' && c.status !== 'approved' ? h('span', { class: 'badge text-bg-secondary mt-1 align-self-start', text: c.status }) : null))));
    }

    const tool = (ic, label, props = {}) => h('button', { type: 'button', class: 'sjc-tool' + (props.primary ? ' sjc-tool-primary' : '') + (props.danger ? ' sjc-tool-danger' : ''), onclick: props.onclick }, icon(ic), h('span', { text: label }));

    /** Show the result at once (row gone, counts adjusted); the server's real numbers follow quietly in the background. */
    function dropNow(c, from, to) {
        const was = { rows: st.rows, total: st.total, counts: { ...counts }, selected: st.selected };
        st.rows = st.rows.filter((x) => x.id !== c.id); st.total = Math.max(0, st.total - 1);
        if (from && counts[from]) counts[from] -= 1;
        if (to) counts[to] = (counts[to] || 0) + 1;
        if (!to) counts.total = Math.max(0, (counts.total || 0) - 1);
        st.selected = null; mail.classList.remove('sjc-has-selection');
        paintFolders(); paintMore(); paintList(); paintReading();
        return () => { st.rows = was.rows; st.total = was.total; counts = was.counts; st.selected = was.selected; paintFolders(); paintMore(); paintList(); paintReading(); };
    }
    const syncLater = () => { refresh(true).catch(() => {}); };
    /** A report leaves the Reported list at once. */
    function dropReport(c) {
        const was = { rows: st.rows, total: st.total, counts: { ...counts }, selected: st.selected };
        st.rows = st.rows.filter((x) => x.id !== c.id); st.total = st.rows.length;
        counts.reports = Math.max(0, (counts.reports || 0) - 1);
        st.selected = null; mail.classList.remove('sjc-has-selection');
        paintFolders(); paintMore(); paintList(); paintReading();
        return () => { st.rows = was.rows; st.total = was.total; counts = was.counts; st.selected = was.selected; paintFolders(); paintMore(); paintList(); paintReading(); };
    }
    /** The screen answers first; if the script then refuses, the row comes back and the reason is said. */
    async function setStatus(c, status, done) {
        if (st.filter === 'reports') { await api({ action: 'setStatus', ids: [c.id], status }); toast(done, 'success'); st.selected = null; mail.classList.remove('sjc-has-selection'); await refresh(); return; }
        const undo = dropNow(c, c.status, status);
        try { await api({ action: 'setStatus', ids: [c.id], status }); } catch (e) { undo(); throw e; }
        toast(done, 'success'); syncLater();
    }
    async function remove(c) {
        if (!await askConfirm('Delete this comment and every reply under it? This cannot be undone.', { confirmText: 'Delete' })) return;
        if (st.filter === 'reports') { await api({ action: 'delete', ids: [c.commentId || c.id] }); toast('Deleted', 'success'); st.selected = null; mail.classList.remove('sjc-has-selection'); await refresh(); return; }
        const undo = dropNow(c, c.status, null);
        try { await api({ action: 'delete', ids: [c.commentId || c.id] }); } catch (e) { undo(); throw e; }
        toast('Deleted', 'success'); syncLater();
    }

    function paintReading() {
        if (st.filter === 'reactions') { paintReactionReading(); return; }
        const c = st.rows.find((x) => x.id === st.selected);
        if (!c) { readingBox.replaceChildren(h('div', { class: 'sjc-empty' }, icon('chat-square-text'), h('div', { text: 'Select a comment to read it' }))); return; }
        const isReport = !!c.reportId;
        const tools = [h('button', { type: 'button', class: 'sjc-tool sjc-back', onclick: () => { mail.classList.remove('sjc-has-selection'); st.selected = null; paintList(); } }, icon('arrow-left'), h('span', { text: 'Back' }))];
        if (isReport) {
            tools.push(tool('trash', 'Delete comment', { primary: true, onclick: guard(() => remove(c)) }),
                tool('check2', 'Dismiss report', { onclick: guard(async () => {
                    const undo = dropReport(c);
                    try { await api({ action: 'resolveReport', reportId: c.reportId }); } catch (e) { undo(); throw e; }
                    toast('Report dismissed', 'success'); syncLater();
                }) }));
        } else {
            if (c.status !== 'approved') tools.push(tool('check2-circle', 'Approve', { primary: true, onclick: guard(() => setStatus(c, 'approved', 'Published')) }));
            if (c.status === 'approved') tools.push(tool('hourglass-split', 'Hold back', { onclick: guard(() => setStatus(c, 'pending', 'Moved to Waiting')) }));
            if (c.status !== 'spam') tools.push(tool('slash-circle', 'Junk', { onclick: guard(() => setStatus(c, 'spam', 'Moved to Junk')) }));
            tools.push(tool('trash', 'Delete', { danger: true, onclick: guard(() => remove(c)) }));
        }
        readingBox.replaceChildren(h('div', { class: 'sjc-toolbar' }, ...tools),
            h('div', { class: 'sjc-message' },
                h('h2', { class: 'sjc-subject', dir: 'auto', text: 'Comment on ' + c.articleId }),
                h('div', { class: 'sjc-sender' }, avatar(c.author, true),
                    h('div', { class: 'sjc-sender-text' }, h('div', { class: 'fw-semibold', dir: 'auto', text: c.author }), h('div', { class: 'small text-muted', text: fmtDate(c.timestamp) })),
                    h('span', { class: 'badge text-bg-light border ms-auto align-self-start', text: c.status })),
                h('div', { class: 'sjc-body', dir: 'auto', text: c.comment || '' }),
                h('div', { class: 'sjc-thread' }),
                isReport && c.reason ? h('div', { class: 'sjc-details' }, h('div', { class: 'sjc-details-title', text: 'Why it was reported' }), h('div', { dir: 'auto', text: c.reason })) : null));
        paintThread(c);
    }

    /** Every comment of one thread, from what the script already lists for the article: the comment this one answers above it, the replies below it. */
    async function paintThread(c) {
        const id = c.commentId || c.id;
        let all;
        try { all = (await api({ action: 'list', status: 'all', articleId: c.articleId, limit: 200 })).comments || []; }
        catch (e) { if (e.name === 'AuthError') ctx.expired?.(); return; }
        const box = st.selected === c.id && readingBox.querySelector('.sjc-thread');
        if (!box) return;                   // another comment was opened meanwhile
        const byId = new Map(all.map((x) => [x.id, x]));
        const parent = byId.get((byId.get(id) || c).parentId || '');
        const replies = [];
        const walk = (pid, depth) => all.filter((x) => x.parentId === pid).sort((x, y) => new Date(x.timestamp) - new Date(y.timestamp)).forEach((x) => { replies.push([x, depth]); if (depth < 6) walk(x.id, depth + 1); });
        walk(id, 0);
        const card = (x, label, depth) => h('div', { class: 'sjc-sent', style: { marginInlineStart: `${28 + depth * 20}px`, borderInlineStartColor: '#6c757d' } },
            h('div', { class: 'small text-muted mb-1' }, icon(label === 'parent' ? 'arrow-return-right' : 'reply-fill'),
                h('span', { class: 'ms-1', dir: 'auto', text: `${label === 'parent' ? 'In reply to ' : ''}${x.author} · ${fmtDate(x.timestamp)}` }),
                x.status !== 'approved' ? h('span', { class: 'badge text-bg-secondary ms-2', text: x.status }) : null),
            h('div', { class: 'sjc-sent-text', dir: 'auto', text: x.comment || '' }));
        // the script lists the newest 200 of an article: past that the parent or some replies may be missing, so say so instead of showing an empty thread
        const cut = all.length >= 200 ? h('div', { class: 'small text-warning mb-2', text: 'This article has more than 200 comments: the thread below may be missing older ones.' }) : null;
        box.replaceChildren(...(cut ? [cut] : []), ...(parent ? [card(parent, 'parent', 0)] : []), ...replies.map(([x, d]) => card(x, 'reply', d + 1)));
    }

    // ---------------------------------------------------------------- Reactions: a list to look at, take out (and bring back) and, when one person abuses it, block.

    async function loadReactions() {
        try { await loadReactionRows(); } catch (e) {
            if (e.code === 'unknown-action') throw new Error('Your Comments script is older than this screen. On the Plugins page press “Update script” on the Comments card, then reload.');          // a script from before Reactions could be managed
            throw e;
        }
        paintFolders();
    }
    async function loadReactionRows() {
        if (st.rview === 'blocked') {
            const r = await api({ action: 'blockedVisitors' });
            const q = st.q.toLowerCase();
            st.rows = r.visitors.filter((v) => !q || v.visitorId.toLowerCase().includes(q)).map((v) => ({ ...v, id: 'b:' + v.visitorId, kind: 'blocked' }));
            st.total = st.rows.length; counts.blocked = r.visitors.length;
        } else {
            const r = await api({ action: 'reactions', status: st.rview, type: st.rtype, q: st.q, limit: PAGE });
            st.rows = r.reactions.map((x) => ({ ...x, id: rid(x), kind: 'reaction' })); st.total = r.total;
            if (!st.q && !st.rtype) { counts.reactions = r.tally.active; counts.reactionsRemoved = r.tally.removed; }          // the list just counted: never older than the numbers beside it
        }
    }

    function paintReactionBar() {
        rbar.hidden = st.filter !== 'reactions';
        if (rbar.hidden) { search.placeholder = 'Search comments…'; return; }
        search.placeholder = 'Search reactions (comment, page, visitor)…';
        const seg = (key, text, n) => h('button', { type: 'button', 'data-rview': key, class: 'btn btn-sm ' + (st.rview === key ? 'btn-primary' : 'btn-outline-secondary'), onclick: () => { st.rview = key; st.selected = null; mail.classList.remove('sjc-has-selection'); guard(load)(); } }, text + (n ? ` ${n}` : ''));
        const type = h('select', { class: 'form-select form-select-sm w-auto ms-auto', 'aria-label': 'Reaction type', hidden: st.rview === 'blocked', onchange: (e) => { st.rtype = e.target.value; guard(load)(); } },
            h('option', { value: '', text: 'All types' }), ...Object.entries(REACTION).map(([k, [em, name]]) => h('option', { value: k, text: `${em} ${name}`, selected: st.rtype === k || null })));
        rbar.replaceChildren(seg('active', 'Active', counts.reactions), seg('removed', 'Removed', counts.reactionsRemoved), seg('blocked', 'Blocked visitors', counts.blocked), type);
    }

    function paintReactionList() {
        if (!st.rows.length) {
            listBox.replaceChildren(h('div', { class: 'p-4 text-center text-muted', text: st.q || st.rtype ? 'Nothing matches.' : st.rview === 'blocked' ? 'Nobody is blocked.' : st.rview === 'removed' ? 'No removed reactions.' : 'No reactions yet.' }));
            return;
        }
        listBox.replaceChildren(...st.rows.map((x) => {
            const pick = () => { st.selected = x.id; mail.classList.add('sjc-has-selection'); paintReactionList(); paintReactionReading(); };
            if (x.kind === 'blocked') {
                return h('button', { type: 'button', role: 'listitem', class: 'sjc-row' + (st.selected === x.id ? ' active' : ''), onclick: pick },
                    h('span', { class: 'sjc-avatar', 'aria-hidden': 'true', text: '🚫' }),
                    h('span', { class: 'sjc-row-main' },
                        h('span', { class: 'sjc-row-top' }, h('span', { class: 'sjc-row-from', text: 'Visitor ' + tag(x.visitorId) }), h('span', { class: 'sjc-row-date', text: fmtDate(x.blockedAt) })),
                        h('span', { class: 'sjc-row-subject', text: x.reactions ? `${x.reactions} active reaction${x.reactions === 1 ? '' : 's'}` : 'No active reactions' }),
                        h('span', { class: 'sjc-row-snippet', text: x.by ? 'Blocked by ' + x.by : 'Blocked' })));
            }
            const [em, name] = REACTION[x.type] || ['•', x.type];
            const on = x.targetType === 'article' ? 'On the article' : (x.commentGone ? 'On a deleted comment' : x.commentText.replace(/\s+/g, ' ').slice(0, 110));
            return h('button', { type: 'button', role: 'listitem', class: 'sjc-row' + (st.selected === x.id ? ' active' : ''), onclick: pick },
                h('span', { class: 'sjc-avatar', 'aria-hidden': 'true', text: em }),
                h('span', { class: 'sjc-row-main' },
                    h('span', { class: 'sjc-row-top' }, h('span', { class: 'sjc-row-from', text: `${name} · visitor ${tag(x.visitorId)}` }), h('span', { class: 'sjc-row-date', text: fmtDate(x.timestamp) })),
                    h('span', { class: 'sjc-row-subject', dir: 'auto', text: on }),
                    h('span', { class: 'sjc-row-snippet', text: x.articleId || '' }),
                    x.removed ? h('span', { class: 'badge text-bg-secondary mt-1 me-1 align-self-start', text: 'removed' }) : null,
                    x.blocked ? h('span', { class: 'badge text-bg-danger mt-1 align-self-start', text: 'blocked' }) : null));
        }));
    }

    /** What is on screen changes first; the script is told next; if it refuses, the rows and numbers come back. */
    function hideNow(ids, delta) {
        const was = { rows: st.rows, total: st.total, counts: { ...counts }, selected: st.selected };
        st.rows = st.rows.filter((x) => !ids.includes(x.id)); st.total = Math.max(0, st.total - ids.length);
        for (const [k, v] of Object.entries(delta)) counts[k] = Math.max(0, (counts[k] || 0) + v);
        st.selected = null; mail.classList.remove('sjc-has-selection');
        paintFolders(); paintMore(); paintReactionList(); paintReactionReading();
        return () => { st.rows = was.rows; st.total = was.total; counts = was.counts; st.selected = was.selected; paintFolders(); paintMore(); paintReactionList(); paintReactionReading(); };
    }
    const item = (x) => ({ targetType: x.targetType, targetId: x.targetId, visitorId: x.visitorId });

    async function reactionStep(x, action, done, delta) {
        const undo = hideNow([x.id], delta);
        try { await api({ action, items: [item(x)] }); } catch (e) { undo(); throw e; }
        toast(done, 'success'); syncLater();
    }
    async function blockVisitor(x) {
        const n = st.rows.filter((y) => y.visitorId === x.visitorId && !y.removed).length;
        if (!await askConfirm(`Block visitor ${tag(x.visitorId)} from reacting?\n\nTheir reactions are removed too (you can restore them one by one) and new ones are refused. You can lift the block later in “Blocked visitors”. A visitor is a browser: someone who clears their browser data gets a new identity.`, { confirmText: 'Block' })) return;
        const ids = st.rows.filter((y) => y.visitorId === x.visitorId && !y.removed).map((y) => y.id);
        const undo = hideNow(st.rview === 'active' ? ids : [], st.rview === 'active' ? { reactions: -ids.length, reactionsRemoved: ids.length, blocked: 1 } : { blocked: 1 });
        try { await api({ action: 'reactionBlock', visitorId: x.visitorId }); } catch (e) { undo(); throw e; }
        toast(n ? `Blocked. ${n} reaction${n === 1 ? '' : 's'} removed.` : 'Blocked', 'success'); syncLater();
    }
    async function unblockVisitor(x) {
        const undo = hideNow([x.id], { blocked: -1 });
        try { await api({ action: 'reactionUnblock', visitorId: x.visitorId }); } catch (e) { undo(); throw e; }
        toast('Block lifted: this visitor can react again', 'success'); syncLater();
    }
    async function purge(x) {
        if (!await askConfirm('Delete this reaction for good? This cannot be undone.', { confirmText: 'Delete' })) return;
        await reactionStep(x, 'reactionPurge', 'Deleted', { reactionsRemoved: -1 });
    }

    function paintReactionReading() {
        const x = st.rows.find((y) => y.id === st.selected);
        if (!x) { readingBox.replaceChildren(h('div', { class: 'sjc-empty' }, icon('emoji-smile'), h('div', { text: st.rview === 'blocked' ? 'Select a visitor' : 'Select a reaction to see it' }))); return; }
        const back = h('button', { type: 'button', class: 'sjc-tool sjc-back', onclick: () => { mail.classList.remove('sjc-has-selection'); st.selected = null; paintReactionList(); paintReactionReading(); } }, icon('arrow-left'), h('span', { text: 'Back' }));
        const showAll = tool('person-lines-fill', 'All from this visitor', { onclick: () => { st.q = x.visitorId; search.value = x.visitorId; st.rview = x.kind === 'blocked' ? 'active' : st.rview; st.selected = null; guard(load)(); } });
        if (x.kind === 'blocked') {
            readingBox.replaceChildren(h('div', { class: 'sjc-toolbar' }, back, tool('unlock', 'Lift block', { primary: true, onclick: guard(() => unblockVisitor(x)) }), showAll),
                h('div', { class: 'sjc-message' }, h('h2', { class: 'sjc-subject', text: 'Blocked visitor ' + tag(x.visitorId) }),
                    h('div', { class: 'sjc-details' }, h('div', { class: 'sjc-details-title', text: 'Details' }),
                        h('div', { text: `Blocked ${fmtDate(x.blockedAt)}${x.by ? ' by ' + x.by : ''}` }), h('div', { text: `Active reactions: ${x.reactions}` }), h('div', { class: 'small text-muted mt-2', text: 'This browser cannot react while blocked. Lifting the block does not bring removed reactions back: restore them in “Removed”.' }))));
            return;
        }
        const [em, name] = REACTION[x.type] || ['•', x.type];
        const tools = [back];
        if (x.removed) tools.push(tool('arrow-counterclockwise', 'Restore', { primary: true, onclick: guard(() => reactionStep(x, 'reactionRestore', 'Restored', { reactions: 1, reactionsRemoved: -1 })) }), tool('trash', 'Delete forever', { danger: true, onclick: guard(() => purge(x)) }));
        else tools.push(tool('x-circle', 'Remove', { primary: true, onclick: guard(() => reactionStep(x, 'reactionRemove', 'Removed. You can restore it from “Removed”.', { reactions: -1, reactionsRemoved: 1 })) }));
        tools.push(x.blocked ? tool('unlock', 'Lift block', { onclick: guard(() => unblockVisitor({ ...x, id: 'b:' + x.visitorId })) }) : tool('slash-circle', 'Block visitor…', { danger: true, onclick: guard(() => blockVisitor(x)) }), showAll);
        const target = x.targetType === 'article'
            ? h('div', { class: 'sjc-body', text: 'On the article ' + x.articleId })
            : h('div', { class: 'sjc-body', dir: 'auto', text: x.commentGone ? 'On a comment that was deleted.' : `On a comment by ${x.commentAuthor}: “${x.commentText}”` });
        readingBox.replaceChildren(h('div', { class: 'sjc-toolbar' }, ...tools),
            h('div', { class: 'sjc-message' },
                h('h2', { class: 'sjc-subject', text: `${em} ${name}` }),
                h('div', { class: 'sjc-sender' }, h('span', { class: 'sjc-avatar sjc-avatar-lg', 'aria-hidden': 'true', text: em }),
                    h('div', { class: 'sjc-sender-text' }, h('div', { class: 'fw-semibold', text: 'Visitor ' + tag(x.visitorId) }), h('div', { class: 'small text-muted', text: fmtDate(x.timestamp) })),
                    h('span', { class: 'ms-auto align-self-start' }, x.removed ? h('span', { class: 'badge text-bg-secondary me-1', text: 'removed' }) : h('span', { class: 'badge text-bg-light border me-1', text: 'counted' }), x.blocked ? h('span', { class: 'badge text-bg-danger', text: 'blocked' }) : null)),
                target,
                x.articleId && x.targetType === 'comment' ? h('div', { class: 'small text-muted mt-2', text: 'Page: ' + x.articleId }) : null));
    }

    paintFolders();
    await load();
}
