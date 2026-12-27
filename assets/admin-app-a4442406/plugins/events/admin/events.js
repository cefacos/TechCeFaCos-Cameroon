/** events.js — the list of events (upcoming, past, drafts) and the editor: when, where, seats, registration window, waiting list, status. */
import { h, toast, dialog, fmtDate } from './dom.js';
import { askConfirm } from './dialog.js';
import { zonedToUtc, utcToZoned, browserZone, validZone } from './time.js';

const FILTERS = [['upcoming', 'Upcoming'], ['past', 'Past'], ['draft', 'Drafts'], ['all', 'All']];
const BADGE = { published: 'success', draft: 'secondary', cancelled: 'danger' };
export const whenText = (e) => { try { return new Intl.DateTimeFormat(undefined, { timeZone: validZone(e.tz) ? e.tz : undefined, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(e.start)); } catch (_) { return fmtDate(new Date(e.start).toISOString()); } };

export async function eventsView(root, ctx) {
    const { api } = ctx;
    const st = { filter: 'upcoming', events: [] };
    const chips = h('div', { class: 'd-flex flex-wrap gap-1' });
    const body = h('div');
    root.replaceChildren(h('div', { class: 'd-flex flex-wrap gap-2 align-items-center mb-3' }, chips,
        h('div', { class: 'ms-auto d-flex gap-2' }, h('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: () => edit(null) }, h('i', { class: 'bi bi-plus-lg me-1' }), 'New event'))), body,
        ctx.info.url ? h('p', { class: 'small text-muted mt-3', text: 'Add the “Events” block to a page in the builder to show these events on your site. New events and changes appear there at once; you do not need to publish again.' }) : null);

    function paintChips() {
        chips.replaceChildren(...FILTERS.map(([key, label]) => h('button', { type: 'button', class: 'btn btn-sm ' + (st.filter === key ? 'btn-primary' : 'btn-outline-secondary'), onclick: () => { st.filter = key; load(); } }, label)));
    }
    async function load() {
        paintChips();
        body.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
        st.events = (await api({ action: 'listEvents', filter: st.filter })).events;
        paint();
    }
    function paint() {
        if (!st.events.length) { body.replaceChildren(h('div', { class: 'card card-body text-center text-muted' }, h('i', { class: 'bi bi-calendar-event fs-1' }), h('p', { class: 'mb-0 mt-2', text: st.filter === 'upcoming' ? 'No upcoming events. Create your first one.' : 'Nothing here.' }))); return; }
        body.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'table-responsive' }, h('table', { class: 'table table-hover align-middle mb-0' },
            h('thead', null, h('tr', null, ['Event', 'When', 'Seats', 'Status', ''].map((x) => h('th', { text: x })))),
            h('tbody', null, st.events.map((e) => h('tr', null,
                h('td', { dir: 'auto' }, h('div', { class: 'fw-semibold', text: e.title }), e.location ? h('div', { class: 'small text-muted', text: e.location }) : null, e.category ? h('span', { class: 'badge text-bg-light', text: e.category }) : null),
                h('td', { class: 'small text-nowrap', text: whenText(e) }),
                h('td', { class: 'small' }, e.capacity ? `${e.counts.seats} / ${e.capacity}` : `${e.counts.seats}`, e.counts.waiting ? h('div', { class: 'text-warning', text: `${e.counts.waiting} waiting` }) : null),
                h('td', null, h('span', { class: 'badge text-bg-' + (BADGE[e.status] || 'secondary'), text: e.status })),
                h('td', { class: 'text-end text-nowrap' },
                    h('button', { class: 'btn btn-sm btn-outline-secondary me-1', type: 'button', onclick: () => ctx.go('registrations', e.id) }, h('i', { class: 'bi bi-people me-1' }), 'Registrations'),
                    h('button', { class: 'btn btn-sm btn-outline-secondary me-1', type: 'button', onclick: () => edit(e) }, 'Edit'),
                    h('button', { class: 'btn btn-sm btn-outline-secondary', type: 'button', title: 'Duplicate', 'aria-label': 'Duplicate', onclick: () => edit({ ...e, id: '', title: e.title + ' (copy)', status: 'draft' }) }, h('i', { class: 'bi bi-copy' }))))))))));
    }

    /** The editor. Date fields are the clock of the chosen time zone, so "18:00 in Cairo" stays 18:00 in Cairo whatever zone this computer is in. */
    function edit(e) {
        const isNew = !e || !e.id;
        const tz0 = e && validZone(e.tz) ? e.tz : browserZone();
        const soon = new Date(Date.now() + 7 * 86400000); soon.setMinutes(0, 0, 0);
        const f = {
            title: e ? e.title : '', tz: tz0, start: e ? utcToZoned(e.start, tz0) : utcToZoned(soon.getTime(), tz0), end: e && e.end ? utcToZoned(e.end, tz0) : '',
            location: e ? e.location : '', link: e ? e.link : '', image: e ? e.image : '', description: e ? e.description : '', category: e ? e.category : '', lang: e ? e.lang : '',
            capacity: e ? e.capacity : 0, seatsPer: e ? e.seatsPer : 0, regOpens: e && e.regOpens ? utcToZoned(e.regOpens, tz0) : '', regCloses: e && e.regCloses ? utcToZoned(e.regCloses, tz0) : '',
            waitlist: e ? !!e.waitlist : true, status: e ? e.status : 'draft', notify: true,
        };
        const shown = { start: f.start, end: f.end, regOpens: f.regOpens, regCloses: f.regCloses }, was = e ? { start: e.start, end: e.end, regOpens: e.regOpens, regCloses: e.regCloses } : {};
        // a time the organiser did not touch keeps its exact stored moment (a repeated hour at a clock change must not shift by one hour just because the event was saved)
        const moment = (k) => (e && f.tz === tz0 && f[k] === shown[k] ? Number(was[k]) || 0 : zonedToUtc(f[k], f.tz));
        const id = (k) => 'sje-f-' + k;
        const text = (k, label, extra = {}) => h('div', { class: extra.col || 'mb-2' }, h('label', { class: 'form-label small', for: id(k), text: label }),
            extra.rows ? h('textarea', { id: id(k), class: 'form-control form-control-sm', rows: extra.rows, maxlength: extra.max, oninput: (ev) => { f[k] = ev.target.value; }, text: f[k], dir: 'auto' })
                : h('input', { id: id(k), class: 'form-control form-control-sm', type: extra.type || 'text', value: f[k], placeholder: extra.placeholder || '', min: extra.min, dir: extra.dir, oninput: (ev) => { f[k] = ev.target.value; } }),
            extra.hint ? h('div', { class: 'form-text', text: extra.hint }) : null);
        const select = (k, label, opts, col) => h('div', { class: col || 'mb-2' }, h('label', { class: 'form-label small', for: id(k), text: label }),
            h('select', { id: id(k), class: 'form-select form-select-sm', onchange: (ev) => { f[k] = ev.target.value; } }, opts.map(([v, l]) => h('option', { value: v, selected: v === f[k], text: l }))));
        /** The picture: pick it from the builder's library when this admin runs inside the builder; the https address stays available (and is the only way on the stand-alone admin page). */
        const pickImage = ctx.boot && ctx.boot.pickImage;
        const pictureField = () => {
            const preview = h('img', { class: 'rounded border me-2', alt: '', style: { width: '120px', height: '75px', objectFit: 'cover', display: f.image ? '' : 'none' }, src: f.image || '' });
            preview.addEventListener('error', () => { preview.style.display = 'none'; });                 // not published yet, or not an image
            const input = h('input', { id: id('image'), class: 'form-control form-control-sm', type: 'url', value: f.image, placeholder: 'https://…', dir: 'ltr' });
            const show = (src) => { preview.style.display = src ? '' : 'none'; if (src) preview.src = src; };
            const set = (url, prev) => { f.image = url; input.value = url; show(prev || url); };
            input.addEventListener('input', () => { f.image = input.value; show(input.value.trim()); });
            const remove = h('button', { class: 'btn btn-sm btn-outline-secondary', type: 'button', onclick: () => set('', '') }, 'Remove');
            const choose = pickImage ? h('button', { class: 'btn btn-sm btn-outline-primary', type: 'button', onclick: () => pickImage((r) => {
                if (!r) return;
                if (r.error) { toast(r.error, 'warning'); return; }
                set(r.url, r.preview);
            }) }, h('i', { class: 'bi bi-images me-1' }), 'Choose picture…') : null;
            return h('div', { class: 'mb-2' }, h('label', { class: 'form-label small', for: id('image'), text: pickImage ? 'Picture (optional)' : 'Picture (https address, optional)' }),
                h('div', { class: 'd-flex align-items-center flex-wrap gap-2 mb-1' }, preview, choose, remove),
                input,
                h('div', { class: 'form-text', text: pickImage ? 'Pictures from your library go online with your next publish. You can also paste the https address of a picture that is already online.' : 'The address of a picture that is already online (it must start with https://).' }));
        };
        const form = h('div', null,
            text('title', 'Title'),
            h('div', { class: 'row g-2' }, text('start', 'Starts', { type: 'datetime-local', col: 'col-sm-6' }), text('end', 'Ends (optional)', { type: 'datetime-local', col: 'col-sm-6' })),
            text('tz', 'Time zone', { placeholder: 'Africa/Cairo', dir: 'ltr', hint: `The times above are the clock in this zone (your computer's: ${browserZone()}). Visitors see the event in this zone too.` }),
            text('location', 'Where'), text('link', 'Link (web address, optional)', { type: 'url', placeholder: 'https://…', dir: 'ltr' }), pictureField(),
            text('description', 'About the event', { rows: 4, max: 4000 }),
            h('div', { class: 'row g-2' }, text('category', 'Category (optional)', { col: 'col-sm-6', hint: 'Lets a page show only “Workshop”s, for example.' }),
                select('lang', 'Language', [['', 'Any'], ['en', 'English'], ['ar', 'العربية']], 'col-sm-6')),
            h('hr'), h('h6', { text: 'Registration' }),
            h('div', { class: 'row g-2' }, text('capacity', 'Seats (0 = no limit)', { type: 'number', min: 0, col: 'col-sm-6' }), text('seatsPer', 'Most seats per registration (0 = plugin default)', { type: 'number', min: 0, col: 'col-sm-6' })),
            h('div', { class: 'row g-2' }, text('regOpens', 'Registration opens (optional)', { type: 'datetime-local', col: 'col-sm-6' }), text('regCloses', 'Registration closes (default: when the event ends)', { type: 'datetime-local', col: 'col-sm-6' })),
            h('div', { class: 'form-check form-switch mb-2' }, h('input', { class: 'form-check-input', type: 'checkbox', id: id('waitlist'), checked: f.waitlist, onchange: (ev) => { f.waitlist = ev.target.checked; } }), h('label', { class: 'form-check-label', for: id('waitlist'), text: 'Keep a waiting list when the event is full' })),
            select('status', 'Status', [['draft', 'Draft (not shown on the site)'], ['published', 'Published'], ['cancelled', 'Cancelled (shown as cancelled)']]),
            !isNew ? h('div', { class: 'form-check mb-1' }, h('input', { class: 'form-check-input', type: 'checkbox', id: id('notify'), checked: true, onchange: (ev) => { f.notify = ev.target.checked; } }), h('label', { class: 'form-check-label small', for: id('notify'), text: 'If I cancel the event, e-mail everyone who registered' })) : null);
        dialog(isNew ? 'New event' : 'Edit event', form, [
            !isNew ? { label: 'Delete', kind: 'outline-danger', onClick: async (close) => { if (!(await askConfirm(`Delete “${e.title}” and its ${e.counts.registrations} registration${e.counts.registrations === 1 ? '' : 's'} for good?`, { confirmText: 'Delete' }))) return false; try { await api({ action: 'deleteEvent', id: e.id }); close(); toast('Deleted', 'success'); await load(); } catch (err) { if (err.name === 'AuthError') throw err; toast(err.message, 'danger'); } return false; } } : null,
            { label: 'Cancel', kind: 'light' },
            { label: 'Save', kind: 'primary', onClick: async () => {
                if (!validZone(f.tz)) { toast('That time zone is not known. Use a name like Africa/Cairo or Europe/London.', 'warning'); return false; }
                const body = { id: isNew ? undefined : e.id, title: f.title, tz: f.tz, start: moment('start'), end: moment('end'), location: f.location, link: f.link, image: f.image, description: f.description,
                    category: f.category, lang: f.lang, capacity: Number(f.capacity) || 0, seatsPer: Number(f.seatsPer) || 0, regOpens: moment('regOpens'), regCloses: moment('regCloses'), waitlist: f.waitlist, status: f.status };
                try {
                    const r = await api({ action: 'saveEvent', event: body, notify: !isNew && f.notify });
                    toast(r.notified ? `Saved. ${r.notified} people were e-mailed.` : r.promoted ? `Saved. ${r.promoted} from the waiting list moved up.` : 'Saved', 'success');
                    await load();
                } catch (err) {
                    if (err.name === 'AuthError') throw err;
                    const m = { 'bad-title': 'Give the event a title.', 'bad-start': 'Choose when it starts.', 'bad-end': 'The end is before the start.', 'bad-link': 'The link must start with http:// or https://.', 'bad-image': 'The picture address must start with https://.', 'bad-registration-window': 'Registration closes before it opens.' };
                    toast(m[err.code] || err.message, 'danger'); return false;
                }
            } },
        ].filter(Boolean), { wide: true });
    }

    await load();
}
