/** services.js — what customers can book. Owner only. */
import { h, toast } from '../../contact/admin/dom.js';
import { pickerFor } from './photo.js';
import { errorText } from './modal.js';
import { askConfirm } from '../../contact/admin/dialog.js';
import { statTile, statTiles } from '../../shared/tiles.js';

export async function servicesView(root, ctx) {
    const { api } = ctx;
    const cfg = await api({ action: 'adminConfig' });
    let list = JSON.parse(JSON.stringify(cfg.services));
    let saved = JSON.parse(JSON.stringify(cfg.services));
    let open = null;                                            // the service whose card is open (one at a time); a new, unsaved one is `open` too
    const panels = new Set();                                   // 'rules', 'page', 'form': the parts shown in the open card
    const agents = (cfg.agents || []).filter((a) => a.active !== false);
    const stats = h('div');
    const design = ctx.boot && ctx.boot.designPage;             // only inside the builder, or its local admin page
    const box = h('div');
    const input = (s, key, type, extra = {}) => h('input', { class: 'form-control form-control-sm', type, value: s[key] ?? '', ...extra, oninput: (e) => { s[key] = type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value; } });
    const labelled = (label, field, cls) => h('label', { class: 'small ' + (cls || '') }, h('span', { class: 'd-block fw-semibold', text: label }), field);
    const RULES = ['confirm', 'leadHours', 'windowDays', 'bufferMinutes', 'cancelBeforeHours'];
    const custom = (s) => RULES.some((k) => s[k] !== '' && s[k] != null);
    /** The rules of one service: each blank field follows the setting for all services (Settings). */
    function rulesPanel(s) {
        const num = (key, label, extra) => labelled(label, h('input', { class: 'form-control form-control-sm', type: 'number', placeholder: 'Same as Settings', value: s[key] ?? '', ...extra,
            oninput: (e) => { s[key] = e.target.value === '' ? '' : Number(e.target.value); } }));
        const confirm = h('select', { class: 'form-select form-select-sm', 'aria-label': 'Confirmation', onchange: (e) => { s.confirm = e.target.value; } },
            [['', 'Same as Settings'], ['manual', 'I confirm each booking first'], ['auto', 'Booked straight away']].map(([v, t]) => h('option', { value: v, text: t, selected: (s.confirm || '') === v })));
        return h('div', { class: 'sjbk-svc-panel' },
            h('div', { class: 'small text-muted mb-2', text: `Rules for “${s.name || 'this service'}”. Leave a field empty to follow the Settings page.` }),
            h('div', { class: 'sjbk-fit' },
                labelled('Confirmation', confirm),
                num('leadHours', 'Minimum notice (hours)', { min: 0, max: 720 }),
                num('windowDays', 'Book up to (days ahead)', { min: 1, max: 365 }),
                num('bufferMinutes', 'Free time kept (min)', { min: 0, max: 240, step: 5 }),
                num('cancelBeforeHours', 'Cancel up to (hours before)', { min: 0, max: 720 })));
    }
    const pickImage = pickerFor(ctx.boot);                     // the picture is picked, never typed (see photo.js)
    const PAGE = ['category', 'intro', 'thanks', 'redirectUrl'];
    function pictureCell(s) {
        const has = /^(https:\/\/|data:image\/)/.test(s.photoUrl || '');
        const button = h('button', { type: 'button', class: 'sjbk-pic', title: has ? 'Change the picture' : 'Add a picture', 'aria-label': (has ? 'Change the picture of ' : 'Add a picture to ') + (s.name || 'service'),
            onclick: () => {
                pickImage((r) => {
                    if (!r) return;
                    if (r.error) { toast(r.error, 'warning'); return; }
                    s.photoUrl = r.url; paint();
                }, { shape: 'wide' });
            } }, has ? h('img', { src: s.photoUrl, alt: '', referrerpolicy: 'no-referrer' }) : h('i', { class: 'bi bi-image' }));
        return h('div', { class: 'sjbk-svc-pic' }, button, has ? h('button', { type: 'button', class: 'btn btn-link btn-sm p-0 d-block mx-auto small', text: 'Remove', 'aria-label': 'Remove the picture of ' + (s.name || 'service'), onclick: () => { s.photoUrl = ''; paint(); } }) : null);
    }
    const hasPage = (s) => PAGE.some((k) => s[k]);
    /** The first line of a Page or Form panel, with its way into the builder: the page itself, or the booking form's look. */
    function panelHead(s, text, part, label, title) {
        return h('div', { class: 'd-flex flex-wrap align-items-center gap-2 mb-2' }, h('div', { class: 'small text-muted me-auto', text }),
            design ? h('button', { type: 'button', class: 'btn btn-sm btn-outline-primary', title, onclick: () => {
                if (!s.id || dirty(s)) { toast('Press Save first, then open the builder.', 'warning'); return; }
                design({ id: s.id, name: s.name, part });
            } }, h('i', { class: 'bi bi-brush me-1' }), label) : null);
    }
    /** How one service looks on the booking page: group, a message before booking and one after. */
    function pagePanel(s) {
        const text = (key, label, hint, extra = {}) => h('div', { class: extra.full ? 'full' : null }, h('label', { class: 'small d-block' }, h('span', { class: 'd-block fw-semibold', text: label }),
            extra.area ? h('textarea', { class: 'form-control form-control-sm', rows: 2, maxlength: 400, oninput: (e) => { s[key] = e.target.value; } }, s[key] || '')
                : h('input', { class: 'form-control form-control-sm', type: extra.type || 'text', value: s[key] || '', placeholder: extra.placeholder || '', oninput: (e) => { s[key] = e.target.value; } })),
            hint ? h('div', { class: 'form-text', text: hint }) : null);
        return h('div', { class: 'sjbk-svc-panel' },
            panelHead(s, `On the booking page: “${s.name || 'this service'}”`, 'page', 'Design page in builder', 'A page of its own for this service, designed in the builder'),
            h('div', { class: 'sjbk-fit wide' },
                text('category', 'Group (optional)', 'Services with the same group name are listed under one heading.', { placeholder: 'Hair, Nails …' }),
                text('intro', 'Message before booking', 'Shown above the dates once this service is chosen: what to bring, how to prepare.', { area: true }),
                text('thanks', 'Message after booking', 'Added to the confirmation, for example the address or a link for an online session.', { area: true }),
                text('redirectUrl', 'Go to this page after booking (optional)', 'A thank-you page, https:// only. Leave empty to stay on the confirmation.', { type: 'url', full: true, placeholder: 'https://example.com/thank-you' })));
    }
    const FORM = ['onlineLink'];
    const hasForm = (s) => FORM.some((k) => s[k]) || s.meet || Number(s.capacity) > 1 || (s.questions || []).length;
    const QTYPES = [['text', 'Short answer'], ['long', 'Long answer'], ['choice', 'One of a list'], ['multi', 'Several of a list'], ['yesno', 'Yes / No']];
    /** Seats, online meeting and the questions the customer answers when booking. */
    function formPanel(s) {
        s.questions = s.questions || [];
        const qbox = h('div');
        const paintQ = () => qbox.replaceChildren(...[...s.questions.map((q, i) => {
            const earlier = s.questions.slice(0, i);
            const parent = h('select', { class: 'form-select form-select-sm', 'aria-label': 'Show only if', onchange: (e) => { q.showIf = e.target.value ? { id: e.target.value, equals: (q.showIf && q.showIf.equals) || 'yes' } : null; paintQ(); } },
                h('option', { value: '', text: 'Always shown' }), earlier.map((x) => h('option', { value: x.id, text: 'Only if “' + (x.label || '…') + '” is', selected: q.showIf && q.showIf.id === x.id })));
            const hasList = q.type === 'choice' || q.type === 'multi';
            return h('div', { class: 'sjbk-qrow' }, h('div', { class: 'sjbk-q' },
                h('div', { class: 'grow' }, h('input', { class: 'form-control form-control-sm', 'aria-label': 'Question', placeholder: 'Question', value: q.label || '', maxlength: 120, oninput: (e) => { q.label = e.target.value; } })),
                h('div', null, h('select', { class: 'form-select form-select-sm', 'aria-label': 'Answer type', onchange: (e) => { q.type = e.target.value; paintQ(); } }, QTYPES.map(([v, t]) => h('option', { value: v, text: t, selected: q.type === v })))),
                h('div', null, h('label', { class: 'small' }, h('input', { class: 'form-check-input me-1', type: 'checkbox', checked: !!q.required, onchange: (e) => { q.required = e.target.checked; } }), 'Required')),
                h('div', { class: 'text-nowrap ms-auto' },
                    h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', 'aria-label': 'Move up', disabled: i === 0, onclick: () => { if (q.showIf && q.showIf.id === s.questions[i - 1].id) { toast('This question is shown only after “' + (s.questions[i - 1].label || 'the question above') + '”, so it has to stay below it. Change its condition first.', 'warning'); return; } s.questions.splice(i - 1, 0, s.questions.splice(i, 1)[0]); paintQ(); } }, '↑'), ' ',
                    h('button', { type: 'button', class: 'btn btn-sm btn-outline-danger', 'aria-label': 'Remove question', onclick: () => { s.questions.splice(i, 1); s.questions.forEach((x) => { if (x.showIf && x.showIf.id === q.id) x.showIf = null; }); paintQ(); } }, '×')),
                hasList ? h('div', { class: 'full' }, h('input', { class: 'form-control form-control-sm', 'aria-label': 'Choices', placeholder: 'Choices, separated by commas', value: (q.options || []).join(', '), oninput: (e) => { q.options = e.target.value.split(',').map((x) => x.trim()).filter(Boolean); } })) : null,
                earlier.length ? h('div', { class: 'grow' }, parent) : null,
                q.showIf ? h('div', { class: 'grow' }, h('input', { class: 'form-control form-control-sm', 'aria-label': 'Answer that shows this question', placeholder: 'this answer (for Yes/No: yes or no)', value: q.showIf.equals || '', oninput: (e) => { q.showIf.equals = e.target.value; } })) : null));
        }), s.questions.length < 10 ? h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', text: '+ Add a question', onclick: () => { s.questions.push({ id: 'q' + Math.random().toString(36).slice(2, 8), label: '', type: 'text', required: false, options: [], showIf: null }); paintQ(); } }) : null].filter(Boolean));
        paintQ();
        return h('div', { class: 'sjbk-svc-panel' },
            panelHead(s, `Group places, online meeting and questions: “${s.name || 'this service'}”`, 'form', 'Design form in builder', 'Open the builder with this service’s booking form selected'),
            h('div', { class: 'sjbk-fit mb-2' },
                labelled('Places per time', h('input', { class: 'form-control form-control-sm', type: 'number', min: 1, max: 100, value: s.capacity || 1, oninput: (e) => { s.capacity = e.target.value === '' ? 1 : Number(e.target.value); } })),
                h('div', { class: 'd-flex align-items-end' }, h('label', { class: 'small' }, h('input', { class: 'form-check-input me-1', type: 'checkbox', checked: !!s.meet, onchange: (e) => { s.meet = e.target.checked; } }), 'Create a Google Meet link')),
                h('div', { class: 'full' }, h('label', { class: 'small w-100' }, h('span', { class: 'd-block fw-semibold', text: 'Or your own meeting address (https://…)' }), h('input', { class: 'form-control form-control-sm', type: 'url', placeholder: 'https://zoom.us/j/…', value: s.onlineLink || '', oninput: (e) => { s.onlineLink = e.target.value; } })))),
            h('div', { class: 'form-text mb-2', text: 'Places above 1 make this a class: several customers can book the same time until it is full. The customer gets the meeting link in the confirmation and the reminders.' }),
            h('div', { class: 'small fw-semibold mb-1', text: 'Questions asked when booking' }), qbox);
    }
    // ── cards ────────────────────────────────────────────────────────────────
    const plain = (s) => JSON.stringify({ ...s, questions: s.questions || [] });          // opening the Form part adds an empty list: not a change
    const dirty = (s) => { const base = saved.find((x) => x.id === s.id); return !s.id || !base || plain(s) !== plain(base); };
    const whoDoes = (s) => agents.filter((a) => (a.serviceIds || []).includes(s.id));
    const clone = (x) => JSON.parse(JSON.stringify(x));

    function paintStats() {
        const bookable = saved.filter((s) => s.active !== false), orphans = bookable.filter((s) => !whoDoes(s).length).length;
        stats.replaceChildren(statTiles(statTile('tags', 'blue', 'Services', saved.length, `${bookable.length} bookable`),
            statTile('person-exclamation', orphans ? 'amber' : 'slate', 'Without a specialist', orphans, orphans ? 'cannot be booked' : 'all are covered'),
            statTile('people', 'teal', 'Group classes', saved.filter((s) => Number(s.capacity) > 1).length, 'more than one place'),
            statTile('sliders', 'violet', 'Own rules', saved.filter(custom).length, 'differ from Settings')));
    }
    async function closeCard(force) {
        if (!open) return true;
        if (!force && dirty(open) && (open.id || open.name)) { if (!(await askConfirm('Discard what you changed on this card?', { confirmText: 'Discard' }))) return false; }
        const at = list.indexOf(open), base = saved.find((x) => x.id === open.id);
        if (!open.id || !base) list.splice(at, 1); else list[at] = clone(base);
        open = null; panels.clear();
        return true;
    }
    async function toggleCard(s) {
        if (open === s) { if (await closeCard()) paint(); return; }
        if (!(await closeCard())) return;
        open = list.find((x) => x.id === s.id) || s; paint();
    }
    /** Saves the list (one card is open at a time, so everything else equals what is saved). The card closes when it worked. */
    async function save(button, next = list) {
        button.disabled = true;
        try {
            const r = await api({ action: 'saveServices', services: next });
            // a script from before pictures could be saved this way drops them without a word
            const dropped = next.some((x) => /^data:/.test(x.photoUrl || '') && r.services.some((y) => y.name === x.name.trim() && !y.photoUrl));
            list = clone(r.services); saved = clone(r.services); open = null; panels.clear(); ctx.config = null; paint();
            if (dropped) toast('Saved, but not the picture: your Booking script is older. Update it first (Dashboard → Plugins → Booking → Update script), then choose the picture again.', 'warning');
            else toast('Services saved', 'success');
        } catch (err) { if (err.name === 'AuthError') throw err; toast(errorText(err.code), 'danger'); button.disabled = false; }
    }
    async function remove(s, button) {
        if (!(await askConfirm(`Remove ${s.name || 'this service'}? Its past bookings stay.`, { confirmText: 'Remove' }))) return;
        await save(button, list.filter((x) => x !== s));
    }
    const panelButton = (name, label, on, title) => h('button', { type: 'button', class: 'btn btn-sm ' + (on ? 'btn-primary' : 'btn-outline-secondary'), 'aria-expanded': String(panels.has(name)), title,
        onclick: () => { if (panels.has(name)) panels.delete(name); else panels.add(name); paint(); } }, label);
    const fact = (icon, text) => h('div', { class: 'sjbk-fact', title: text }, h('i', { class: 'bi bi-' + icon }), h('span', { dir: 'auto', text }));
    const thumb = (s) => h('span', { class: 'sjbk-thumb' }, /^(https:\/\/|data:image\/)/.test(s.photoUrl || '') ? h('img', { src: s.photoUrl, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : h('i', { class: 'bi bi-tag', 'aria-hidden': 'true' }));

    /** Closed: the picture and a few facts. Open: the whole row's width, with the fields. */
    function serviceCard(s) {
        const isOpen = open === s;
        const head = h('div', { class: 'sjbk-card-head' });
        const refreshHead = () => head.replaceChildren(thumb(s), h('div', { class: 'sjbk-card-id' },
            h('div', { class: 'fw-semibold sjbk-card-name', dir: 'auto', text: s.name || 'New service' }),
            h('div', { class: 'small text-muted', text: [s.durationMin ? `${s.durationMin} min` : '', s.price ? `${s.price} ${s.currency || ''}`.trim() : ''].filter(Boolean).join(' · ') }),
            h('div', null, ...[!s.id ? ['Not saved yet', 'text-bg-warning'] : null, s.id && dirty(s) ? ['Unsaved changes', 'text-bg-warning'] : null, s.active === false ? ['Not bookable', 'text-bg-secondary'] : null].filter(Boolean).map(([t, c]) => h('span', { class: `badge ${c} me-1`, text: t })))),
            h('i', { class: 'bi bi-chevron-' + (isOpen ? 'up' : 'down') + ' ms-auto text-muted', 'aria-hidden': 'true' }));
        refreshHead();
        const card = h('div', { class: 'sjbk-card sjbk-svc' + (isOpen ? ' open' : '') },
            h('button', { type: 'button', class: 'sjbk-card-toggle', 'aria-expanded': String(isOpen), onclick: () => toggleCard(s) }, head));
        if (!isOpen) {
            const names = whoDoes(s).map((a) => a.name);
            const extras = [s.category, Number(s.capacity) > 1 ? `Class of ${s.capacity}` : '', s.meet || s.onlineLink ? 'Online' : '', (s.questions || []).length ? `${s.questions.length} question${s.questions.length === 1 ? '' : 's'}` : '', custom(s) ? 'Own rules' : ''].filter(Boolean);
            card.append(h('div', { class: 'sjbk-facts' }, fact('card-text', s.description || 'No description'), fact('people', names.length ? names.join(', ') : 'No specialist yet'),
                extras.length ? fact('stars', extras.join(' · ')) : null));
            return card;
        }
        const body = h('div', { class: 'sjbk-card-body' },
            h('div', { class: 'sjbk-svc-top pt-3' }, pictureCell(s),
                h('div', { class: 'sjbk-svc-fields' },
                    labelled('Name', input(s, 'name', 'text', { placeholder: 'Haircut' }), 'grow'),
                    labelled('Description', input(s, 'description', 'text'), 'grow'),
                    labelled('Minutes', input(s, 'durationMin', 'number', { min: 5, max: 480, step: 5 })),
                    labelled('Price', input(s, 'price', 'number', { min: 0 })),
                    labelled('Currency', input(s, 'currency', 'text', { placeholder: 'SAR', maxlength: 6 })))),
            h('div', { class: 'sjbk-svc-bar' },
                h('label', { class: 'small' }, h('input', { class: 'form-check-input me-1', type: 'checkbox', checked: s.active !== false, 'aria-label': 'Bookable', onchange: (e) => { s.active = e.target.checked; } }), 'On'),
                h('code', { class: 'small text-muted', title: 'Use this ID in the Booking block to offer only this service', text: s.id ? 'ID ' + s.id : '' }),
                h('div', { class: 'ms-auto d-flex gap-1 flex-wrap' },
                    panelButton('rules', 'Rules', custom(s), 'Rules for this service: confirmation, notice, booking window …'),
                    panelButton('page', 'Page', hasPage(s), 'How this service looks on the booking page: group and messages'),
                    panelButton('form', 'Form', hasForm(s), 'Group places, online meeting, questions for the customer'))),
            panels.has('rules') ? rulesPanel(s) : null, panels.has('page') ? pagePanel(s) : null, panels.has('form') ? formPanel(s) : null,
            h('div', { class: 'd-flex gap-2 mt-3' },
                h('button', { type: 'button', class: 'btn btn-primary', text: 'Save', onclick: (e) => save(e.target) }),
                h('button', { type: 'button', class: 'btn btn-outline-secondary', text: 'Cancel', onclick: async () => { if (await closeCard(true)) paint(); } }),
                s.id ? h('button', { type: 'button', class: 'btn btn-sm btn-outline-danger ms-auto', text: 'Remove service', onclick: (e) => remove(s, e.target) }) : null));
        for (const type of ['input', 'change', 'click']) body.addEventListener(type, refreshHead);          // the "Unsaved changes" mark follows the fields
        card.append(body);
        return card;
    }
    /** The booking block's buttons ask for one service's page settings or form (see main.js). */
    const asked = ctx.boot && ctx.boot.resume;
    if (asked) {
        delete ctx.boot.resume;
        open = list.find((s) => s.id === asked.service) || list[0] || null;
        if (open) panels.add(asked.panel === 'page' ? 'page' : 'form');
    }
    const addRow = h('div', { class: 'mt-3' }, h('button', { type: 'button', class: 'btn btn-outline-primary btn-sm', onclick: async () => {
        if (!(await closeCard())) return;
        const s = { id: '', name: '', description: '', durationMin: 30, price: 0, currency: list[0]?.currency || '', active: true, confirm: '', leadHours: '', windowDays: '', bufferMinutes: '', cancelBeforeHours: '', photoUrl: '', category: '', intro: '', thanks: '', redirectUrl: '', capacity: 1, meet: false, onlineLink: '', questions: [] };
        list.push(s); open = s; paint();
        box.querySelector('.sjbk-card.open')?.scrollIntoView?.({ block: 'nearest' });
    } }, h('i', { class: 'bi bi-plus-lg me-1' }), 'Add service'));
    function paint() {
        paintStats();
        box.replaceChildren(list.length ? h('div', { class: 'sjbk-cards' }, ...list.map(serviceCard)) : h('p', { class: 'text-muted small', text: 'No services yet. Add the first one below.' }));
        addRow.hidden = !!(open && !open.id);
    }
    root.replaceChildren(h('div', { class: 'sjbk-page' },
        h('h5', { class: 'mb-3', text: 'Services' }),
        stats, box, addRow,
        h('p', { class: 'small text-muted mt-3', text: 'A service is bookable when at least one specialist does it (Team & hours). A removed service keeps its past bookings. “Rules” sets a service’s own confirmation, notice, booking window and cancellation time; the other services follow Settings.' })));
    paint();
}
