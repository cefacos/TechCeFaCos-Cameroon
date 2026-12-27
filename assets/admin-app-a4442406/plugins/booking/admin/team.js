/** team.js — agents (hours, services, calendar) and time off. Owner only. Working hours live here, in the Sheet; the calendar supplies what is already busy. */
import { h, toast } from '../../contact/admin/dom.js';
import { pickerFor } from './photo.js';
import { askConfirm } from '../../contact/admin/dialog.js';
import { modal, errorText } from './modal.js';
import { statTile, statTiles } from '../../shared/tiles.js';
import { dataTable } from '../../shared/table.js';

const DAYS = [[1, 'Monday'], [2, 'Tuesday'], [3, 'Wednesday'], [4, 'Thursday'], [5, 'Friday'], [6, 'Saturday'], [0, 'Sunday']];
const clone = (x) => JSON.parse(JSON.stringify(x));

export async function teamView(root, ctx) {
    const { api } = ctx;
    const cfg = await api({ action: 'adminConfig' });
    ctx.config = cfg;
    let agents = clone(cfg.agents), saved = clone(cfg.agents), timeOff = clone(cfg.timeOff), savedOff = clone(cfg.timeOff);
    let open = null;                                             // the specialist whose card is open (one at a time); a new, unsaved one is `open` too
    let rows = [], rowsNote = '';                                // every booking (latest 500), loaded in the background for the cards and the appointment tables
    let tab = 'upcoming';
    const apptSort = {};                                         // the column the appointment table is sorted by
    const stats = h('div');
    const services = cfg.services;

    /** The photo is picked, never typed (see photo.js). */
    const pickImage = pickerFor(ctx.boot);
    function pictureField(a, refreshHead) {
        const preview = h('span', { class: 'sjbk-photo-preview' });
        const remove = h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', onclick: () => set('') }, 'Remove');
        const show = (src) => {
            preview.replaceChildren(h('span', { 'aria-hidden': 'true', text: (Array.from((a.name || '?').trim())[0] || '?').toUpperCase() }));
            remove.hidden = !src;
            if (!/^(https?:|blob:|data:image\/)/.test(src || '')) return;
            const img = h('img', { src, alt: '', referrerpolicy: 'no-referrer' }); img.addEventListener('error', () => img.remove()); preview.append(img);   // not an image any more: the letter stays
        };
        function set(url, prev) { a.photoUrl = url; show(prev || url); refreshHead(); }
        show(a.photoUrl);
        const choose = h('button', { type: 'button', class: 'btn btn-sm btn-outline-primary', onclick: () => pickImage((r) => {
            if (!r) return;
            if (r.error) { toast(r.error, 'warning'); return; }
            set(r.url, r.preview);
        }) }, h('i', { class: 'bi bi-images me-1' }), 'Choose photo…');
        return h('div', { class: 'col-md-6' }, h('div', { class: 'form-label small', text: 'Photo (optional)' }),
            h('div', { class: 'd-flex align-items-center flex-wrap gap-2 mb-1' }, preview, choose, remove),
            h('div', { class: 'form-text', text: 'The picture is made small and saved with the specialist. Press Save to keep it.' }));
    }

    const paintAgent = (a, refreshHead) => {
        const field = (key, label, extra = {}) => h('div', { class: extra.col || 'col-md-4' }, h('label', { class: 'form-label small', text: label }),
            h('input', { class: 'form-control', type: extra.type || 'text', value: a[key] || '', placeholder: extra.placeholder || '', oninput: (e) => { a[key] = e.target.value; refreshHead(); } }));
        const hoursBox = h('div');
        const paintHours = () => {
            hoursBox.replaceChildren(...DAYS.map(([day, name]) => {
                const ranges = a.weeklyHours.filter((x) => x.day === day);
                const row = h('div', { class: 'sjbk-hours-row' }, h('span', { class: 'day', text: name }));
                if (!ranges.length) row.append(h('span', { class: 'text-muted small', text: 'Closed' }));
                ranges.forEach((r) => row.append(h('span', { class: 'd-inline-flex align-items-center gap-1' },
                    h('input', { class: 'form-control form-control-sm', type: 'time', value: r.start, 'aria-label': name + ' from', oninput: (e) => { r.start = e.target.value; } }), '–',
                    h('input', { class: 'form-control form-control-sm', type: 'time', value: r.end, 'aria-label': name + ' to', oninput: (e) => { r.end = e.target.value; } }),
                    h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', title: 'Remove', 'aria-label': 'Remove these hours', onclick: () => { a.weeklyHours.splice(a.weeklyHours.indexOf(r), 1); paintHours(); } }, '×'))));
                row.append(h('button', { type: 'button', class: 'btn btn-sm btn-outline-primary ms-auto', text: ranges.length ? '+ Add (break)' : '+ Open', onclick: () => {
                    const last = ranges[ranges.length - 1];
                    a.weeklyHours.push(last ? { day, start: last.end, end: '17:00' } : { day, start: '09:00', end: '17:00' }); paintHours();
                } }));
                return row;
            }));
        };
        /** One day set up, the rest follows: the same ranges (breaks included) are copied from Monday. */
        function copyMonday(days) {
            const mon = a.weeklyHours.filter((x) => x.day === 1);
            a.weeklyHours = a.weeklyHours.filter((x) => x.day === 1 || !days.includes(x.day)).concat(days.filter((d) => d !== 1).flatMap((d) => mon.map((r) => ({ day: d, start: r.start, end: r.end }))));
            paintHours();
        }
        paintHours();
        /** Days with their own hours (a Saturday clinic, a short day before a holiday): they replace the weekly hours of that date. To close a day use Time off. */
        const specialBox = h('div');
        const paintSpecial = () => {
            a.specialDays = a.specialDays || [];
            specialBox.replaceChildren(
                ...a.specialDays.map((d) => { d.hours = d.hours && d.hours.length ? d.hours : [{ start: '10:00', end: '14:00' }]; const r = d.hours[0];
                    return h('div', { class: 'sjbk-hours-row' },
                        h('input', { class: 'form-control form-control-sm', type: 'date', value: d.date || '', 'aria-label': 'Special day', style: { maxWidth: '160px' }, oninput: (e) => { d.date = e.target.value; } }),
                        h('span', { class: 'd-inline-flex align-items-center gap-1' },
                            h('input', { class: 'form-control form-control-sm', type: 'time', value: r.start, 'aria-label': 'Special day from', oninput: (e) => { r.start = e.target.value; } }), '–',
                            h('input', { class: 'form-control form-control-sm', type: 'time', value: r.end, 'aria-label': 'Special day to', oninput: (e) => { r.end = e.target.value; } })),
                        h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary ms-auto', title: 'Remove', 'aria-label': 'Remove this special day', onclick: () => { a.specialDays.splice(a.specialDays.indexOf(d), 1); paintSpecial(); } }, '×')); }),
                h('button', { type: 'button', class: 'btn btn-sm btn-outline-primary mt-2', text: '+ Add a special day', onclick: () => { a.specialDays.push({ date: '', hours: [{ start: '10:00', end: '14:00' }] }); paintSpecial(); } }));
        };
        paintSpecial();
        const calBox = h('div');
        const paintCal = () => {
            calBox.replaceChildren(
                h('div', { class: 'col-md-4' }, h('label', { class: 'form-label small', text: 'Calendar' }),
                    h('select', { class: 'form-select', onchange: (e) => { a.calendarMode = e.target.value; paintCal(); } },
                        h('option', { value: 'owned', text: 'Create one for them (shared with their e-mail)', selected: a.calendarMode !== 'linked' }),
                        h('option', { value: 'linked', text: 'Use a calendar that already exists', selected: a.calendarMode === 'linked' }))),
                a.calendarMode === 'linked' ? h('div', { class: 'col-md-8' }, h('label', { class: 'form-label small', text: 'Calendar id' }),
                    h('input', { class: 'form-control', value: a.calendarId || '', placeholder: 'name@gmail.com or xxxx@group.calendar.google.com', oninput: (e) => { a.calendarId = e.target.value.trim(); } }),
                    h('div', { class: 'form-text', text: 'In Google Calendar: Settings → the calendar → Share with specific people → add the Google account that owns this booking script with “Make changes to events”. Then paste its “Calendar ID” here.' }))
                    : h('div', { class: 'col-md-8 small text-muted align-self-end', text: a.calendarId ? 'Calendar ready. The specialist gets Google’s “calendar shared” e-mail when they are added.' : 'A calendar is created when you save.' }));
        };
        paintCal();
        return h('div', { class: 'sjbk-agent' },
            a.id ? h('div', { class: 'small text-muted mb-1' }, 'ID ', h('code', { text: a.id }), ' (use it in the Booking block to preselect this person)') : null,
            h('div', { class: 'row g-2' },
                field('name', 'Name'), field('title', 'Title (optional)'), field('email', 'E-mail (alerts and the shared calendar)', { type: 'email' }),
                pictureField(a, refreshHead), field('bio', 'Tagline (shown under their name on the booking page, optional)', { col: 'col-md-6', placeholder: 'Fades, beards and hot-towel shaves' }),
                h('div', { class: 'col-12' }, h('label', { class: 'form-label small d-block', text: 'Offers these services' }),
                    ...services.map((s) => h('label', { class: 'form-check form-check-inline' }, h('input', { class: 'form-check-input', type: 'checkbox', checked: (a.serviceIds || []).includes(s.id), onchange: (e) => { const set = new Set(a.serviceIds || []); e.target.checked ? set.add(s.id) : set.delete(s.id); a.serviceIds = [...set]; } }), h('span', { class: 'form-check-label', text: s.name })))),
                calBox),
            h('div', { class: 'mt-3 fw-semibold small', text: 'Working hours' }),
            h('div', { class: 'sjbk-quick' },
                h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', text: 'Copy Monday to Tuesday–Friday', onclick: () => copyMonday([2, 3, 4, 5]) }),
                h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', text: 'Copy Monday to every day', onclick: () => copyMonday([0, 1, 2, 3, 4, 5, 6]) }),
                h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', text: 'Close the weekend', onclick: () => { a.weeklyHours = a.weeklyHours.filter((x) => x.day !== 0 && x.day !== 6); paintHours(); } })),
            hoursBox,
            h('div', { class: 'mt-3 fw-semibold small', text: 'Special days' }), h('div', { class: 'form-text mb-1', text: 'A date with its own hours instead of the weekly ones, for example an extra Saturday. To close a day, add Time off instead.' }), specialBox,
            h('div', { class: 'mt-3' }, h('label', { class: 'form-label small', text: 'Also treat these calendars as busy (optional, one id per line — for example their personal calendar)' }),
                h('textarea', { class: 'form-control', rows: 2, oninput: (e) => { a.alsoBlock = e.target.value.split(/\s+/).filter(Boolean).slice(0, 5); } }, (a.alsoBlock || []).join('\n'))),
            h('div', { class: 'd-flex align-items-center gap-3 mt-3 flex-wrap' },
                h('label', { class: 'form-check form-switch mb-0' }, h('input', { class: 'form-check-input', type: 'checkbox', checked: a.active !== false, onchange: (e) => { a.active = e.target.checked; refreshHead(); } }), h('span', { class: 'form-check-label', text: 'Takes bookings' })),
                h('label', { class: 'form-check form-switch mb-0' }, h('input', { class: 'form-check-input', type: 'checkbox', checked: a.notifyByEmail !== false, onchange: (e) => { a.notifyByEmail = e.target.checked; } }), h('span', { class: 'form-check-label', text: 'E-mail them new bookings' })),
                h('label', { class: 'form-check form-switch mb-0' }, h('input', { class: 'form-check-input', type: 'checkbox', checked: a.notifyByPush !== false, onchange: (e) => { a.notifyByPush = e.target.checked; } }), h('span', { class: 'form-check-label', text: 'Browser notifications' })),
                a.id ? h('button', { type: 'button', class: 'btn btn-sm btn-outline-danger ms-auto', text: 'Remove', onclick: () => removeAgent(a) }) : null));
    };


    // ── cards ────────────────────────────────────────────────────────────────
    const SHORT = { 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat', 0: 'Sun' };
    const ORDER = [1, 2, 3, 4, 5, 6, 0];
    /** "Mon–Fri 09:00–17:00 · Sat 10:00–14:00": consecutive days with the same hours are joined. */
    function hoursSummary(a) {
        const per = ORDER.map((d) => ({ d, t: (a.weeklyHours || []).filter((x) => x.day === d).sort((x, y) => x.start.localeCompare(y.start)).map((x) => `${x.start}–${x.end}`).join(', ') }));
        const groups = [];
        for (const x of per) { if (!x.t) continue; const last = groups[groups.length - 1]; if (last && last.t === x.t && ORDER.indexOf(last.to) === ORDER.indexOf(x.d) - 1) last.to = x.d; else groups.push({ from: x.d, to: x.d, t: x.t }); }
        return groups.length ? groups.map((g) => `${SHORT[g.from]}${g.to !== g.from ? '–' + SHORT[g.to] : ''} ${g.t}`).join(' · ') : 'No working hours';
    }
    const live = (b) => b.status === 'pending' || b.status === 'confirmed';
    const mine = (a) => (a.id ? rows.filter((b) => b.agentId === a.id) : []);
    const nextOf = (a) => mine(a).filter((b) => live(b) && b.endAt > Date.now()).sort((x, y) => x.startAt - y.startAt)[0];
    /** The form fills in some empty fields as it opens (no special days, no extra calendars): they must not count as a change. */
    const plain = (a) => JSON.stringify({ ...a, specialDays: (a.specialDays || []).map((d) => ({ date: d.date || '', hours: d.hours && d.hours.length ? d.hours : [{ start: '10:00', end: '14:00' }] })), alsoBlock: a.alsoBlock || [] });
    const dirty = (a) => { const base = saved.find((s) => s.id === a.id); return !a.id || !base || plain(a) !== plain(base); };
    const avatar = (a) => {
        const initial = h('span', { class: 'sjbk-avatar-fallback', 'aria-hidden': 'true', text: (Array.from((a.name || '?').trim())[0] || '?').toUpperCase() });
        if (!/^(https:\/\/|data:image\/)/.test(a.photoUrl || '')) return h('span', { class: 'sjbk-avatar' }, initial);
        const img = h('img', { src: a.photoUrl, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
        img.addEventListener('error', () => img.remove());
        return h('span', { class: 'sjbk-avatar' }, initial, img);
    };
    const STATUS = { pending: 'Waiting', confirmed: 'Confirmed', completed: 'Completed', no_show: 'No show', cancelled: 'Cancelled' };
    const whenOf = (b) => { try { return new Date(b.date + 'T00:00:00Z').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) + ' ' + b.time; } catch (_) { return b.date + ' ' + b.time; } };

    /** The card's facts: the booking page's picture, then a few lines. */
    function cardFacts(a) {
        const names = (a.serviceIds || []).map((id) => services.find((s) => s.id === id)?.name).filter(Boolean);
        const n = nextOf(a), count = mine(a).filter((b) => live(b) && b.endAt > Date.now()).length;
        return h('div', { class: 'sjbk-facts' },
            h('div', { class: 'sjbk-fact', title: names.join(', ') }, h('i', { class: 'bi bi-scissors' }), h('span', { text: names.length ? names.join(', ') : 'No services' })),
            h('div', { class: 'sjbk-fact' }, h('i', { class: 'bi bi-clock' }), h('span', { text: hoursSummary(a) })),
            h('div', { class: 'sjbk-fact' }, h('i', { class: 'bi bi-calendar-check' }), h('span', { text: !a.id ? '—' : (n ? `Next: ${whenOf(n)} · ${count} coming` : (rows.length || !rowsPending ? 'Nothing booked' : 'Loading…')) })));
    }
    let rowsPending = true;

    /** The appointments of one specialist: totals, then the list under three tabs. */
    function appointments(a) {
        const all = mine(a), now = Date.now();
        const sets = {
            upcoming: all.filter((b) => live(b) && b.endAt > now).sort((x, y) => x.startAt - y.startAt),
            past: all.filter((b) => b.status !== 'cancelled' && !(live(b) && b.endAt > now)).sort((x, y) => y.startAt - x.startAt),
            cancelled: all.filter((b) => b.status === 'cancelled').sort((x, y) => y.startAt - x.startAt),
        };
        const box = h('div', { class: 'sjbk-appts' });
        const paintTable = () => {
            const list = sets[tab].slice(0, 30);
            box.replaceChildren(
                h('div', { class: 'btn-group btn-group-sm mb-2', role: 'group', 'aria-label': 'Appointments' }, ['upcoming', 'past', 'cancelled'].map((k) => h('button', { type: 'button', class: 'btn ' + (tab === k ? 'btn-primary' : 'btn-outline-secondary'), onclick: () => { tab = k; paintTable(); } }, `${{ upcoming: 'Upcoming', past: 'Past', cancelled: 'Cancelled' }[k]} ${sets[k].length}`))),
                list.length ? dataTable(h('table', null,
                    h('thead', null, h('tr', null, ['When', 'Customer', 'Service', 'Status'].map((t) => h('th', { text: t })))),
                    h('tbody', null, list.map((b) => h('tr', null, h('td', { class: 'text-nowrap', 'data-sort': `${b.date} ${b.time}`, text: whenOf(b) }), h('td', { dir: 'auto' }, ctx.openCustomer ? h('button', { type: 'button', class: 'sjbk-who', title: 'See this customer', onclick: async () => { if (await closeCard()) ctx.openCustomer(b); } }, b.name) : b.name, h('div', { class: 'small text-muted', text: b.phone })), h('td', { dir: 'auto', text: b.serviceName }), h('td', null, h('span', { class: 'sjbk-st sjbk-st-' + b.status, text: STATUS[b.status] || b.status })))))), { sort: apptSort })
                    : h('p', { class: 'small text-muted', text: rowsPending ? 'Loading…' : 'Nothing here.' }),
                ...[sets[tab].length > 30 ? h('div', { class: 'small text-muted', text: `Showing 30 of ${sets[tab].length}. Open the Bookings folders to see the rest.` }) : null,
                    rowsNote ? h('div', { class: 'small text-muted', text: rowsNote }) : null].filter(Boolean));
        };
        paintTable();
        return h('div', { class: 'mt-4' }, h('div', { class: 'fw-semibold small mb-1', text: 'Appointments' }), box);
    }

    async function closeCard(force) {
        if (!open) return true;
        if (!force && dirty(open) && (open.id || open.name)) { if (!(await askConfirm('Discard what you changed on this card?', { confirmText: 'Discard' }))) return false; }
        if (!open.id) agents.splice(agents.indexOf(open), 1);
        else { const i = agents.indexOf(open); agents[i] = clone(saved.find((s) => s.id === open.id) || open); }
        open = null;
        return true;
    }
    async function toggle(a) {
        if (open === a) { if (await closeCard()) paint(); return; }
        if (!(await closeCard())) return;
        open = agents.find((x) => x.id === a.id) || a; tab = 'upcoming'; paint();
    }

    function paintCard(a) {
        const isOpen = open === a;
        const headBox = h('div', { class: 'sjbk-card-head' });
        const refreshHead = () => {
            headBox.replaceChildren(avatar(a), h('div', { class: 'sjbk-card-id' },
                h('div', { class: 'fw-semibold sjbk-card-name', dir: 'auto', text: a.name || 'New specialist' }),
                h('div', { class: 'small text-muted', dir: 'auto', text: [a.title, a.email].filter(Boolean).join(' · ') }),
                h('div', null, ...[!a.id ? ['Not saved yet', 'text-bg-warning'] : null, a.id && dirty(a) ? ['Unsaved changes', 'text-bg-warning'] : null, a.active === false ? ['Not taking bookings', 'text-bg-secondary'] : null].filter(Boolean).map(([t, c]) => h('span', { class: `badge ${c} me-1`, text: t })))),
                h('i', { class: 'bi bi-chevron-' + (isOpen ? 'up' : 'down') + ' ms-auto text-muted', 'aria-hidden': 'true' }));
        };
        refreshHead();
        const button = h('button', { type: 'button', class: 'sjbk-card-toggle', 'aria-expanded': String(isOpen), onclick: () => toggle(a) }, headBox);
        const card = h('div', { class: 'sjbk-card' + (isOpen ? ' open' : '') }, button, isOpen ? null : cardFacts(a));
        if (isOpen) card.append(h('div', { class: 'sjbk-card-body' }, paintAgent(a, refreshHead), a.id ? appointments(a) : null,
            a.id && ctx.openSpecialist ? h('button', { type: 'button', class: 'btn btn-sm btn-outline-primary mt-1', onclick: async () => { if (await closeCard()) ctx.openSpecialist(a); } }, h('i', { class: 'bi bi-clock-history me-1' }), 'Full history') : null,
            h('div', { class: 'd-flex gap-2 mt-3' }, h('button', { type: 'button', class: 'btn btn-primary', text: 'Save', onclick: (e) => save(e, a) }), h('button', { type: 'button', class: 'btn btn-outline-secondary', text: 'Cancel', onclick: async () => { if (await closeCard(true)) { paint(); toast('Changes discarded', 'info'); } } }))));
        return card;
    }

    const cardsBox = h('div');
    const offBox = h('div');
    const paintOff = () => {
        offBox.replaceChildren(timeOff.length
            ? h('ul', { class: 'list-group mb-2' }, timeOff.map((t) => h('li', { class: 'list-group-item d-flex justify-content-between align-items-center' },
                h('span', null, h('strong', { text: t.agentId ? (agents.find((a) => a.id === t.agentId)?.name || t.agentId) : 'Everyone' }), ` — ${t.from}${t.to && t.to !== t.from ? ' → ' + t.to : ''}${t.startTime ? ` (${t.startTime}–${t.endTime})` : ''}${t.reason ? ' · ' + t.reason : ''}`),
                h('button', { class: 'btn btn-sm btn-outline-danger', text: 'Remove', onclick: () => { timeOff.splice(timeOff.indexOf(t), 1); saveOff(); } }))))
            : h('p', { class: 'text-muted small', text: 'No time off planned. Any event on a specialist’s calendar also blocks that time automatically.' }));
    };
    function paintStats() {
        const coming = rows.filter((b) => live(b) && b.endAt > Date.now());
        const taking = agents.filter((a) => a.id && a.active !== false).length;
        const count = (list) => (rowsPending ? '…' : list.length);
        stats.replaceChildren(statTiles(statTile('people', 'blue', 'Specialists', agents.filter((a) => a.id).length, `${taking} taking bookings`),
            statTile('calendar-check', 'teal', 'Coming', count(coming), 'appointments ahead'),
            statTile('calendar-day', 'violet', 'Today', count(coming.filter((b) => b.date === ctx.info.today)), 'still to come'),
            statTile('airplane', timeOff.length ? 'amber' : 'slate', 'Time off', timeOff.length, 'planned entries')));
    }
    const paint = () => {
        paintStats();
        cardsBox.replaceChildren(agents.length ? h('div', { class: 'sjbk-cards' }, ...agents.map(paintCard)) : h('p', { class: 'text-muted small', text: 'No specialists yet. Add the first one below.' }));
        addRow.hidden = !!(open && !open.id);                                    // the new-member form is open: no second one
        paintOff();
    };

    function addOff() {
        const t = { agentId: '', from: '', to: '', startTime: '', endTime: '', reason: '' };
        const inp = (key, label, type = 'date') => h('div', { class: 'mb-2' }, h('label', { class: 'form-label small', text: label }), h('input', { class: 'form-control', type, oninput: (e) => { t[key] = e.target.value; } }));
        modal('Add time off', h('div', null,
            h('label', { class: 'form-label small', text: 'Who' }),
            h('select', { class: 'form-select mb-2', onchange: (e) => { t.agentId = e.target.value; } }, h('option', { value: '', text: 'Everyone' }), agents.filter((a) => a.id).map((a) => h('option', { value: a.id, text: a.name }))),
            h('div', { class: 'row' }, h('div', { class: 'col' }, inp('from', 'From')), h('div', { class: 'col' }, inp('to', 'To (optional)'))),
            h('div', { class: 'row' }, h('div', { class: 'col' }, inp('startTime', 'From time (optional)', 'time')), h('div', { class: 'col' }, inp('endTime', 'To time (optional)', 'time'))), inp('reason', 'Reason (optional)', 'text')),
            [{ label: 'Cancel' }, { label: 'Add', kind: 'primary', onClick: () => {
                if (!t.from) { toast('Choose a start date', 'warning'); return false; }
                if (!!t.startTime !== !!t.endTime || (t.startTime && t.endTime && t.startTime >= t.endTime)) { toast('Set both times (the second after the first), or leave both empty to close the whole day.', 'warning'); return false; }
                timeOff.push({ agentId: t.agentId || null, from: t.from, to: t.to || t.from, ...(t.startTime && t.endTime ? { startTime: t.startTime, endTime: t.endTime } : {}), ...(t.reason ? { reason: t.reason } : {}) });
                saveOff();
            } }]);
    }

    /** Saves the team (one card is open at a time, so everything else equals what is saved). The card closes when it worked. */
    async function save(e, a) {
        if (!(a.name || '').trim()) { toast('Give the specialist a name first.', 'warning'); return; }
        e.target.disabled = true;
        try {
            const r = await api({ action: 'saveAgents', agents });
            // a script from before photos could be saved this way drops the picture without a word
            const dropped = agents.some((x) => /^data:/.test(x.photoUrl || '') && r.agents.some((y) => y.name === x.name.trim() && !y.photoUrl));
            if (dropped) toast('Saved, but not the photo: your Booking script is older. Update it first (Dashboard → Plugins → Booking → Update script), then choose the photo again.', 'warning');
            agents = clone(r.agents); saved = clone(r.agents); open = null;
            ctx.config = await api({ action: 'adminConfig' });
            paint();
            if (r.problems && r.problems.length) toast(r.problems.map((p) => `${p.name}: ${p.code === 'calendar-access' ? 'that calendar is not shared with this account yet' : 'the calendar could not be created'}`).join(' · '), 'warning');
            else toast('Team saved', 'success');
        } catch (err) { if (err.name === 'AuthError') throw err; toast(errorText(err.code), 'danger'); e.target.disabled = false; }
    }

    async function removeAgent(a) {
        if (!(await askConfirm(`Remove ${a.name || 'this specialist'}? Their past bookings stay in the sheet; their calendar is not deleted.`, { confirmText: 'Remove' }))) return;
        try {
            const r = await api({ action: 'saveAgents', agents: agents.filter((x) => x !== a) });
            agents = clone(r.agents); saved = clone(r.agents); open = null; ctx.config = await api({ action: 'adminConfig' }); paint(); toast('Removed', 'success');
        } catch (err) { if (err.name === 'AuthError') throw err; toast(errorText(err.code), 'danger'); }
    }

    /** Time off is saved the moment it is added or removed (it is a list of its own, not part of a specialist). */
    async function saveOff() {
        try { const o = await api({ action: 'saveTimeOff', timeOff }); timeOff = clone(o.timeOff); savedOff = clone(o.timeOff); paintOff(); paintStats(); toast('Time off saved', 'success'); }
        catch (err) { if (err.name === 'AuthError') throw err; timeOff = clone(savedOff); paintOff(); paintStats(); toast(errorText(err.code), 'danger'); }          // the list shown is the list the script holds: a failed write is not left on screen as if saved
    }

    const addRow = h('div', { class: 'mt-3' });
    const addBtn = h('button', { type: 'button', class: 'btn btn-outline-primary btn-sm', onclick: async () => {
        if (!(await closeCard())) return;
        const a = { id: '', name: '', title: '', email: '', active: true, serviceIds: services.map((x) => x.id), weeklyHours: [1, 2, 3, 4, 5].map((day) => ({ day, start: '09:00', end: '17:00' })), calendarMode: 'owned', alsoBlock: [], notifyByEmail: true, calendarId: '', specialDays: [], photoUrl: '', bio: '' };
        agents.push(a); open = a; paint();
        cardsBox.querySelector('.sjbk-card.open')?.scrollIntoView?.({ block: 'nearest' });
    } }, h('i', { class: 'bi bi-plus-lg me-1' }), 'Add specialist');

    addRow.append(addBtn);
    root.replaceChildren(h('div', { class: 'sjbk-page' },
        h('h5', { class: 'mb-3', text: 'Team & hours' }),
        stats,
        services.length ? null : h('div', { class: 'alert alert-warning small', text: 'Add at least one service first (Services), then choose who does it.' }),
        cardsBox,
        addRow,
        h('hr', { class: 'my-4' }),
        h('h6', { text: 'Time off' }), offBox, h('button', { type: 'button', class: 'btn btn-outline-secondary btn-sm', text: '+ Add time off', onclick: addOff })));
    paint();
    // The bookings come in the background: the cards show their facts as soon as they are here.
    api({ action: 'listBookings', filter: 'all', limit: 500 }).then((r) => { rows = r.bookings; rowsNote = r.total > r.bookings.length ? `Only the latest ${r.bookings.length} of ${r.total} bookings are counted here.` : ''; rowsPending = false; if (!open || open.id) paint(); })
        .catch((err) => { rowsPending = false; if (err.name === 'AuthError') throw err; rowsNote = 'The appointments could not be loaded: the cards show no counts. Close and reopen this tab to try again.'; if (!open || open.id) paint(); });
}
