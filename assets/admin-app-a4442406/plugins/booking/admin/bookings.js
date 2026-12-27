/** bookings.js — bookings as mail: folders (left rail, in app.js) | list | reading pane with the actions. */
import { h, toast } from '../../contact/admin/dom.js';
import { askConfirm } from '../../contact/admin/dialog.js';
import { modal, errorText } from './modal.js';

export const FOLDERS = [['pending', 'Waiting for me', 'hourglass-split'], ['today', 'Today', 'calendar-day'], ['upcoming', 'Upcoming', 'calendar-check'],
                        ['past', 'Past', 'clock-history'], ['cancelled', 'Cancelled', 'x-circle'], ['all', 'All bookings', 'collection']];
const icon = (name) => h('i', { class: 'bi bi-' + name });
const STATUS_TEXT = { pending: 'Waiting', confirmed: 'Confirmed', completed: 'Completed', no_show: 'No show', cancelled: 'Cancelled' };

const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const niceDate = (d) => { try { return dayFmt.format(new Date(d + 'T00:00:00Z')); } catch (_) { return d; } };
const fmtStamp = (ms) => { try { return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch (_) { return ''; } };

export function avatar(name, big) {
    const s = (name || '?').trim();
    let hash = 0; for (const c of s) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
    return h('span', { class: 'sjc-avatar' + (big ? ' sjc-avatar-lg' : ''), style: { background: `hsl(${hash % 360} 45% 42%)` }, 'aria-hidden': 'true', text: (Array.from(s)[0] || '?').toUpperCase() });
}
export const statusBadge = (s) => h('span', { class: 'sjbk-st sjbk-st-' + s, text: STATUS_TEXT[s] || s });

export async function bookingsView(root, ctx) {
    const { api } = ctx;
    const st = { q: '', rows: [], total: 0, selected: ctx.selected || null };
    if (!ctx.config) ctx.config = await api({ action: 'adminConfig' });

    const search = h('input', { class: 'form-control form-control-sm', type: 'search', placeholder: 'Search name, phone, service…', 'aria-label': 'Search bookings',
        onkeydown: (e) => { if (e.key === 'Enter') { st.q = e.target.value.trim(); load(); } } });
    const listBox = h('div', { class: 'sjc-list', role: 'list' });
    const note = h('div', { class: 'sjc-note small text-muted' });
    const readingBox = h('section', { class: 'sjc-reading', 'aria-live': 'polite' });
    const title = h('div', { class: 'sjc-listtitle fw-semibold', text: (FOLDERS.find(([k]) => k === ctx.filter) || FOLDERS[0])[1] });
    const split = h('div', { class: 'sjbk-split' },
        h('section', { class: 'sjc-listpane' },
            h('div', { class: 'sjc-listbar' }, title, h('div', { class: 'ms-auto d-flex gap-1' },
                h('button', { type: 'button', class: 'btn btn-sm btn-primary', onclick: () => newBooking() }, icon('plus-lg'), ' New'),
                h('button', { type: 'button', class: 'btn btn-sm btn-light', title: 'Refresh', 'aria-label': 'Refresh', onclick: () => refresh(true) }, icon('arrow-clockwise')))),
            h('div', { class: 'sjc-searchbar' }, search), note, listBox),
        readingBox);
    root.replaceChildren(split);

    async function refreshCounts() {
        try { const i = await api({ action: 'info' }); Object.assign(ctx.counts, i.counts); ctx.info.counts = i.counts; ctx.repaintNav(); } catch (e) { if (e.name === 'AuthError') throw e; }
    }
    async function refresh(sync) {
        if (sync) { try { await api({ action: 'sync' }); } catch (e) { if (e.name === 'AuthError') throw e; } }
        await refreshCounts();
        await load();
    }
    async function load() {
        listBox.replaceChildren(h('div', { class: 'p-3 text-muted', text: 'Loading…' }));
        const r = await api({ action: 'listBookings', filter: ctx.filter, q: st.q, limit: 200 });
        st.rows = r.bookings; st.total = r.total;
        note.textContent = st.total > st.rows.length ? `Showing ${st.rows.length} of ${st.total}.` : '';
        if (st.selected && !st.rows.some((x) => x.id === st.selected)) st.selected = null;
        paintList(); paintReading();
    }

    function paintList() {
        if (!st.rows.length) { listBox.replaceChildren(h('div', { class: 'p-4 text-center text-muted', text: st.q ? 'No bookings match your search.' : 'Nothing here.' })); return; }
        listBox.replaceChildren(...st.rows.map((b) => h('button', { type: 'button', role: 'listitem', class: 'sjc-row' + (b.status === 'pending' ? ' unread' : '') + (st.selected === b.id ? ' active' : ''), onclick: () => { st.selected = b.id; split.classList.add('sjc-has-selection'); paintList(); paintReading(); } },
            avatar(b.name),
            h('span', { class: 'sjc-row-main' },
                h('span', { class: 'sjc-row-top' }, h('span', { class: 'sjc-row-from', dir: 'auto', text: b.name }), h('span', { class: 'sjc-row-date', text: `${niceDate(b.date)} ${b.time}` })),
                h('span', { class: 'sjc-row-subject', dir: 'auto', text: `${b.serviceName} · ${b.agentName}` }),
                h('span', { class: 'sjc-row-snippet' }, statusBadge(b.status))))));
    }

    /** The customer's name; for the owner it opens their page. */
    const who = (b) => (ctx.openCustomer ? h('button', { type: 'button', class: 'sjbk-who', title: 'See this customer', onclick: () => ctx.openCustomer(b, b.id) }, b.name) : b.name);

    async function act(b, status, confirmMsg) {
        if (confirmMsg && !(await askConfirm(confirmMsg, { confirmText: 'Yes' }))) return;
        try { await api({ action: 'setStatus', id: b.id, status }); toast('Saved', 'success'); b.status = status; paintReading(); await refresh(false); }
        catch (e) { if (e.name === 'AuthError') throw e; toast(errorText(e.code), 'danger'); }
    }

    const tool = (ic, label, props = {}) => h(props.href ? 'a' : 'button', { class: 'sjc-tool' + (props.danger ? ' sjc-tool-danger' : '') + (props.primary ? ' sjc-tool-primary' : ''), type: props.href ? null : 'button', href: props.href, target: props.href ? '_blank' : null, rel: props.href ? 'noopener' : null, onclick: props.onclick },
        icon(ic), h('span', { text: label }));

    function paintReading() {
        const b = st.rows.find((x) => x.id === st.selected);
        if (!b) { readingBox.replaceChildren(h('div', { class: 'sjc-empty' }, icon('calendar2-week'), h('div', { text: 'Select a booking to see it' }))); return; }
        const live = b.status === 'pending' || b.status === 'confirmed';
        const wa = (b.phone || '').replace(/[^\d]/g, '');
        const kv = (k, v) => v ? h('div', { class: 'sjc-kv' }, h('span', { class: 'sjc-k', text: k }), h('span', { dir: 'auto', text: v })) : null;
        const [y, m, d] = b.date.split('-');
        readingBox.replaceChildren(
            h('div', { class: 'sjc-toolbar' },
                h('button', { type: 'button', class: 'sjc-tool sjc-back', onclick: () => { split.classList.remove('sjc-has-selection'); st.selected = null; paintList(); paintReading(); } }, icon('arrow-left'), h('span', { text: 'Back' })),
                b.status === 'pending' ? tool('check2-circle', 'Confirm', { primary: true, onclick: () => act(b, 'confirmed') }) : null,
                live ? tool('arrow-left-right', 'Change time', { onclick: () => reschedule(b) }) : null,
                live ? tool('person-check', 'Done', { onclick: () => act(b, 'completed') }) : null,
                live ? tool('person-x', 'No show', { onclick: () => act(b, 'no_show', 'Mark this booking as a no-show?') }) : null,
                wa ? tool('whatsapp', 'WhatsApp', { href: 'https://wa.me/' + wa }) : null,
                tool('calendar3', 'Calendar', { href: `https://calendar.google.com/calendar/r/day/${y}/${Number(m)}/${Number(d)}` }),
                live ? tool('x-circle', 'Cancel', { danger: true, onclick: () => act(b, 'cancelled', 'Cancel this booking? The time becomes free and the customer is told.') }) : null),
            h('div', { class: 'sjc-message' },
                h('h2', { class: 'sjc-subject', dir: 'auto', text: `${b.serviceName} — ${niceDate(b.date)} ${b.time}` }),
                h('div', { class: 'sjc-sender' }, avatar(b.name, true), h('div', { class: 'sjc-sender-text' },
                    h('div', { class: 'fw-semibold', dir: 'auto' }, who(b)),
                    b.email ? h('a', { class: 'small', href: 'mailto:' + b.email, text: b.email }) : null,
                    h('div', { class: 'small text-muted', text: b.phone })), h('span', { class: 'ms-auto align-self-start' }, statusBadge(b.status))),
                b.notes ? h('div', { class: 'sjc-body', dir: 'auto', text: b.notes }) : null,
                (b.answers || []).length ? h('div', { class: 'sjc-details' }, h('div', { class: 'sjc-details-title', text: 'Answers' }), ...b.answers.map((x) => kv(x.q, x.a))) : null,
                h('div', { class: 'sjc-details' }, h('div', { class: 'sjc-details-title', text: 'Details' }),
                    kv('With', b.agentName), b.join ? h('div', { class: 'sjc-kv' }, h('span', { class: 'sjc-k', text: 'Join link' }), h('a', { href: b.join, target: '_blank', rel: 'noopener', text: b.join })) : null, kv('Length', `${b.durationMin} min`), kv('Price', b.price ? `${b.price} ${b.currency || ''}`.trim() : ''),
                    kv('Booked', `${fmtStamp(b.createdAt)} · ${b.source === 'admin' ? 'by you' : 'online'}`), b.cancelledBy ? kv('Cancelled by', b.cancelledBy) : null, kv('Language', b.lang), kv('Booking id', b.id))));
    }

    // ── dialogs ──────────────────────────────────────────────────────────────
    /**
     * The free start times for one day, as buttons: only times the script would accept (working hours, time off, the booking window, other bookings), so a wrong time
     * cannot be typed. `args()` gives the current { serviceId, agentId, date, exceptId }; `onPick(slot)` is told the chosen { time, agentId }.
     */
    function slotPicker(args, selected, onPick) {
        const box = h('div', { class: 'sjbk-slots' });
        let seq = 0, chosen = selected || '';
        async function reload() {
            const mine = ++seq, a = args();
            onPick(null);          // the earlier choice belongs to the earlier day or person: nothing can be saved with it while the new times load
            box.replaceChildren(h('div', { class: 'small text-muted', text: 'Looking for free times…' }));
            if (!a.serviceId || !a.date) { box.replaceChildren(h('div', { class: 'small text-muted', text: 'Choose the service and the day.' })); return; }
            try {
                const r = await api({ action: 'adminSlots', ...a });
                if (mine !== seq) return;                                                      // a newer choice was made meanwhile
                if (!r.slots.length) { chosen = ''; onPick(null); box.replaceChildren(h('div', { class: 'small text-danger', text: 'No free time on this day. Pick another day, or check the working hours (Team & hours).' })); return; }
                if (!r.slots.some((x) => x.time === chosen)) { chosen = ''; onPick(null); }
                box.replaceChildren(h('div', { class: 'd-flex flex-wrap gap-1', role: 'group', 'aria-label': 'Free times' }, r.slots.map((x) => h('button', {
                    type: 'button', class: 'btn btn-sm ' + (x.time === chosen ? 'btn-primary' : 'btn-outline-secondary'), 'data-time': x.time, title: x.agentName,
                    onclick: (e) => { chosen = x.time; box.querySelectorAll('button').forEach((bt) => { bt.className = 'btn btn-sm ' + (bt === e.currentTarget ? 'btn-primary' : 'btn-outline-secondary'); }); onPick(x); },
                }, x.time))));
                const keep = r.slots.find((x) => x.time === chosen); if (keep) onPick(keep);
            } catch (e) { if (e.name === 'AuthError') throw e; if (mine === seq) box.replaceChildren(h('div', { class: 'small text-danger', text: errorText(e.code) })); }
        }
        return { box, reload };
    }

    function reschedule(b) {
        const date = h('input', { class: 'form-control', type: 'date', value: b.date, min: ctx.info.today || null });
        const agents = ctx.config.agents.filter((a) => a.active !== false && (a.serviceIds || []).includes(b.serviceId));
        const agent = h('select', { class: 'form-select' }, h('option', { value: '', text: `Same (${b.agentName})` }), agents.map((a) => h('option', { value: a.id, text: a.name })));
        let pick = null;
        const picker = slotPicker(() => ({ serviceId: b.serviceId, agentId: agent.value || b.agentId, date: date.value, exceptId: b.id }), b.time, (x) => { pick = x; });
        date.addEventListener('change', () => picker.reload()); agent.addEventListener('change', () => picker.reload());
        modal('Change the time', h('div', null,
            h('label', { class: 'form-label small', text: 'Date' }), date, h('label', { class: 'form-label small mt-2', text: 'Specialist' }), agent,
            h('label', { class: 'form-label small mt-2', text: 'Start time' }), picker.box,
            h('p', { class: 'small text-muted mt-2 mb-0', text: 'Only free times are offered: your working hours, time off and other bookings are respected, the minimum notice is not. The calendar event moves with it and the customer is told.' })),
            [{ label: 'Cancel' }, { label: 'Move booking', kind: 'primary', onClick: async () => {
                if (!pick) { toast('Pick a free time first.', 'danger'); return false; }
                try { await api({ action: 'reschedule', id: b.id, date: date.value, time: pick.time, agentId: agent.value ? agent.value : (pick.agentId === b.agentId ? '' : pick.agentId) }); toast('Moved', 'success'); await refresh(false); }
                catch (e) { if (e.name === 'AuthError') throw e; toast(errorText(e.code), 'danger'); return false; }
            } }]);
        picker.reload();
    }

    function newBooking(person) {
        const services = ctx.config.services.filter((s) => s.active !== false);
        const f = { serviceId: services[0] ? services[0].id : '', agentId: 'any', date: ctx.info.today || '', time: '', name: '', phone: '', email: '', notes: '', ...(person || {}) };
        let picker = null;
        const agentSel = h('select', { class: 'form-select', onchange: (e) => { f.agentId = e.target.value; picker?.reload(); } });
        const paintAgents = () => {
            const list = ctx.config.agents.filter((a) => a.active !== false && (a.serviceIds || []).includes(f.serviceId));
            agentSel.replaceChildren(h('option', { value: 'any', text: 'Any available' }), list.map((a) => h('option', { value: a.id, text: a.name })));
            f.agentId = 'any';
        };
        const field = (key, label, type = 'text', extra = {}) => h('div', { class: 'mb-2' }, h('label', { class: 'form-label small', text: label }), h('input', { class: 'form-control', type, value: f[key], ...extra, oninput: (e) => { f[key] = e.target.value; if (key === 'date') picker?.reload(); } }));
        const svc = h('select', { class: 'form-select', onchange: (e) => { f.serviceId = e.target.value; paintAgents(); picker?.reload(); } }, services.map((s) => h('option', { value: s.id, text: `${s.name} (${s.durationMin} min)` })));
        paintAgents();
        let chosenAgent = '';
        picker = slotPicker(() => ({ serviceId: f.serviceId, agentId: f.agentId, date: f.date }), '', (x) => { f.time = x ? x.time : ''; chosenAgent = x ? x.agentId : ''; });
        modal('New booking', h('div', null,
            h('label', { class: 'form-label small', text: 'Service' }), svc, h('label', { class: 'form-label small mt-2', text: 'Specialist' }), agentSel,
            h('div', { class: 'mt-2' }, field('date', 'Date', 'date', { min: ctx.info.today || null })),
            h('label', { class: 'form-label small', text: 'Start time' }), picker.box,
            h('div', { class: 'mt-3' }, field('name', 'Customer name'), field('phone', 'Phone', 'tel'), field('email', 'E-mail (optional)', 'email'), field('notes', 'Notes (optional)'))),
            [{ label: 'Cancel' }, { label: 'Book it', kind: 'primary', onClick: async () => {
                if (!f.time) { toast('Pick a free time first.', 'danger'); return false; }
                try { const r = await api({ action: 'createBooking', ...f, agentId: f.agentId === 'any' && chosenAgent ? chosenAgent : f.agentId }); toast('Booked', 'success'); st.selected = r.booking.id; await refresh(false); }
                catch (e) { if (e.name === 'AuthError') throw e; toast(errorText(e.code), 'danger'); return false; }
            } }]);
        picker.reload();
    }

    await load();
    if (st.selected) split.classList.add('sjc-has-selection');
    if (ctx.newFor) newBooking(ctx.newFor);
    // Look at the calendar for changes made by hand (moved or deleted events); the list repaints only when something changed.
    api({ action: 'sync' }).then((r) => { const x = r.result || {}; if (x.moved || x.cancelled || x.created) return refresh(false); }).catch(() => {});
}
