/** submissions.js — one table per form, one column per question: filter by status, search, choose columns, bulk status / delete, notes, CSV. */
import { h, toast, dialog, csvCell, download, fmtDate } from './dom.js';
import { askConfirm } from './dialog.js';
import { formPicker, emptyState } from './ui.js';
import { core as sig } from '../../../js/signature_core.js';

const LONG = { textarea: 1, signature: 1 };
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* private mode */ } } };

/** Plain text for a cell / CSV: a signature becomes a short note instead of its stroke data. */
export function cellText(field, value) {
    if (value == null || value === '') return '';
    if (field && field.type === 'signature') { const r = sig.validate(value); return r.clean && r.clean.t ? 'typed signature: ' + r.clean.t : '[handwritten signature]'; }
    return String(value);
}

export async function submissionsView(root, ctx) {
    const { api } = ctx;
    if (!ctx.info.forms.length) { root.replaceChildren(emptyState(ctx)); return; }
    const st = { status: 'all', q: '', rows: [], total: 0, columns: [], fields: [], selected: new Set() };
    const keyCols = () => 'sjf-cols-' + ctx.formId;

    const picker = formPicker(ctx, () => { st.status = 'all'; st.q = ''; load(); });
    const chips = h('div', { class: 'd-flex flex-wrap gap-1' });
    const note = h('div', { class: 'small text-muted my-2' });
    const body = h('div');
    const bulk = h('div', { class: 'd-flex flex-wrap gap-2 align-items-center my-2 d-none' });
    const search = h('input', { class: 'form-control form-control-sm', type: 'search', placeholder: 'Search, then press Enter', style: { maxWidth: '240px' }, 'aria-label': 'Search the answers',
        onkeydown: (e) => { if (e.key === 'Enter') runSearch(); },
        onsearch: () => { if (!search.value.trim() && st.q) runSearch(); } });                  // the little × of a search box: show everything again
    const runSearch = () => { const q = search.value.trim(); if (q === st.q) return; st.q = q; load(); };
    const searchBtn = h('button', { class: 'btn btn-sm btn-outline-secondary', type: 'button', title: 'Search', 'aria-label': 'Search', onclick: runSearch }, h('i', { class: 'bi bi-search' }));
    const colBtn = h('button', { class: 'btn btn-sm btn-outline-secondary', type: 'button', onclick: chooseColumns }, h('i', { class: 'bi bi-layout-three-columns me-1' }), 'Columns');
    root.replaceChildren(
        h('div', { class: 'd-flex flex-wrap gap-2 align-items-center mb-2' }, picker, chips,
            h('div', { class: 'ms-auto d-flex gap-2 flex-wrap' }, h('div', { class: 'd-flex gap-1' }, search, searchBtn), colBtn,
                h('button', { class: 'btn btn-sm btn-outline-secondary', type: 'button', onclick: exportCsv }, h('i', { class: 'bi bi-download me-1' }), 'CSV'),
                h('a', { class: 'btn btn-sm btn-outline-secondary sjf-sheetlink', target: '_blank', rel: 'noopener', href: ctx.form().sheetUrl || '#' }, h('i', { class: 'bi bi-box-arrow-up-right me-1' }), 'Open the Sheet'))),
        bulk, note, body);

    const form = () => ctx.form();
    const isEditor = ctx.info.role === 'editor';          // reads, sets statuses and notes; never deletes
    const colIds = () => {
        const saved = store.get(keyCols());
        const ids = st.columns.map((c) => c.id);
        if (saved) return ids.filter((i) => i === '@item' || saved.includes(i));
        const firstFew = st.fields.filter((f) => !LONG[f.type]).slice(0, 5).map((f) => f.id);       // a sensible default: the first few short answers
        return ids.filter((i) => i === '@item' || firstFew.includes(i));
    };
    const fieldOf = (id) => st.fields.find((f) => f.id === id);
    const labelOf = (c) => (fieldOf(c.id) ? fieldOf(c.id).label : c.id === '@item' ? 'Item' : `${c.label || c.id} (archived)`);

    function paintChips() {
        const f = form(), counts = f.counts || {};
        const sheet = root.querySelector('.sjf-sheetlink');
        sheet.href = f.sheetUrl || '#'; sheet.classList.toggle('d-none', !f.sheetUrl);
        const opts = [['all', 'All', (counts.total || 0) - (counts.spam || 0)], ...f.statuses.map((s) => [s, s === 'spam' ? 'Spam' : s.charAt(0).toUpperCase() + s.slice(1), counts[s] || 0])];
        chips.replaceChildren(...opts.map(([key, label, n]) => h('button', { type: 'button', class: 'btn btn-sm ' + (st.status === key ? 'btn-primary' : 'btn-outline-secondary'), onclick: () => { st.status = key; load(); } },
            label, h('span', { class: 'badge text-bg-light ms-1', text: String(n) }))));
    }

    const more = h('button', { class: 'btn btn-sm btn-outline-secondary mt-2 d-none', type: 'button', text: 'Show older', onclick: showOlder });
    body.after(more);

    function paintNote() {
        note.textContent = st.total > st.rows.length ? `Showing the latest ${st.rows.length} of ${st.total}.` : '';
        more.classList.toggle('d-none', st.total <= st.rows.length);
    }

    async function showOlder() {
        const mine = loadSeq;
        more.disabled = true;
        try {
            const r = await api({ action: 'list', form: ctx.formId, status: st.status, q: st.q, limit: 200, offset: st.rows.length });
            if (mine !== loadSeq) return;
            const have = new Set(st.rows.map((x) => x.id));          // a new submission shifts the pages by one: never show a row twice
            st.rows.push(...r.rows.filter((x) => !have.has(x.id))); st.total = r.total;
            paintNote(); paint();
        } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); } finally { more.disabled = false; }
    }

    let loadSeq = 0;
    async function load() {
        const mine = ++loadSeq;
        paintChips();
        more.classList.add('d-none');
        body.replaceChildren(h('div', { class: 'p-3 text-muted', text: 'Loading…' }));
        const r = await api({ action: 'list', form: ctx.formId, status: st.status, q: st.q, limit: 200 });
        if (mine !== loadSeq) return;          // a newer search or filter was asked for meanwhile
        st.rows = r.rows; st.total = r.total; st.columns = r.columns; st.fields = r.fields; st.selected.clear();
        paintNote();
        paintBulk(); paint();
    }

    async function refreshCounts() { try { await ctx.refresh(); } catch (e) { if (e.name === 'AuthError') throw e; } paintChips(); }
    async function act(fn, msg) { try { await fn(); toast(msg, 'success'); await refreshCounts(); await load(); } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); } }

    function statusSelect(row, onChange) {
        return h('select', { class: 'form-select form-select-sm sjf-status-sel', 'aria-label': 'Status', onclick: (e) => e.stopPropagation(), onchange: (e) => onChange(e.target.value) },
            [...new Set([row.status, ...form().statuses])].map((s) => h('option', { value: s, selected: s === row.status, text: s })));
    }

    function paintBulk() {
        const n = st.selected.size;
        bulk.classList.toggle('d-none', !n);
        bulk.replaceChildren(h('span', { class: 'small', text: `${n} selected` }),
            h('select', { class: 'form-select form-select-sm', style: { width: 'auto' }, 'aria-label': 'Set status', onchange: (e) => { const v = e.target.value; if (v) act(() => api({ action: 'setStatus', form: ctx.formId, ids: [...st.selected], status: v }), 'Status changed'); } },
                h('option', { value: '', text: 'Set status…' }), form().statuses.map((s) => h('option', { value: s, text: s }))),
            isEditor ? '' : h('button', { class: 'btn btn-sm btn-outline-danger', type: 'button', text: 'Delete', onclick: async () => {
                if (await askConfirm(`Delete ${n} submission${n === 1 ? '' : 's'} permanently?`, { confirmText: 'Delete' })) act(() => api({ action: 'delete', form: ctx.formId, ids: [...st.selected] }), 'Deleted');
            } }));
    }

    function paint() {
        if (!st.rows.length) { body.replaceChildren(h('div', { class: 'card card-body text-center text-muted', text: st.q ? 'No submissions match your search.' : 'Nothing here yet.' })); return; }
        const cols = colIds().map((id) => st.columns.find((c) => c.id === id)).filter(Boolean);
        const all = h('input', { type: 'checkbox', class: 'form-check-input', 'aria-label': 'Select all', onchange: (e) => { st.rows.forEach((r) => (e.target.checked ? st.selected.add(r.id) : st.selected.delete(r.id))); paintBulk(); paint(); } });
        all.checked = st.selected.size === st.rows.length;
        body.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'table-responsive' }, h('table', { class: 'table table-hover align-middle mb-0 sjf-table' },
            h('thead', null, h('tr', null, h('th', null, all), h('th', { text: 'Received' }), h('th', { text: 'Status' }), cols.map((c) => h('th', { text: labelOf(c) })))),
            h('tbody', null, st.rows.map((r) => h('tr', { class: 'sjf-row', tabindex: '0', onclick: () => openRow(r), onkeydown: (e) => { if (e.key === 'Enter') openRow(r); } },
                h('td', { onclick: (e) => e.stopPropagation() }, h('input', { type: 'checkbox', class: 'form-check-input', 'aria-label': 'Select', checked: st.selected.has(r.id), onchange: (e) => { if (e.target.checked) st.selected.add(r.id); else st.selected.delete(r.id); paintBulk(); } })),
                h('td', { class: 'small text-nowrap', text: fmtDate(r.time) }),
                h('td', null, statusSelect(r, (v) => act(() => api({ action: 'setStatus', form: ctx.formId, ids: [r.id], status: v }), 'Status changed'))),
                cols.map((c) => h('td', { class: 'sjf-cell', dir: 'auto', title: cellText(fieldOf(c.id), r.values[c.id]), text: cellText(fieldOf(c.id), r.values[c.id]) }))))))))); 
    }

    function chooseColumns() {
        const chosen = new Set(colIds());
        const list = h('div', null, st.columns.map((c) => h('div', { class: 'form-check' },
            h('input', { class: 'form-check-input', type: 'checkbox', id: 'sjf-col-' + c.id, checked: chosen.has(c.id), onchange: (e) => { if (e.target.checked) chosen.add(c.id); else chosen.delete(c.id); } }),
            h('label', { class: 'form-check-label', for: 'sjf-col-' + c.id, text: labelOf(c) }))));
        dialog('Columns in the table', list, [{ label: 'Cancel', kind: 'light' }, { label: 'Show these', kind: 'primary', onClick: () => { store.set(keyCols(), st.columns.map((c) => c.id).filter((i) => chosen.has(i))); paint(); } }]);
    }

    function openRow(r) {
        const noteBox = h('textarea', { class: 'form-control', rows: 3, maxlength: 1000, placeholder: 'A private note for you and your team', text: r.notes || '' });
        const details = h('div', null,
            h('div', { class: 'small text-muted mb-2', text: [fmtDate(r.time), r.lang, r.page && !/^https?:\/\//.test(r.page) ? r.page : ''].filter(Boolean).join(' · ') }),
            r.page && /^https?:\/\//.test(r.page) ? h('a', { href: r.page, target: '_blank', rel: 'noopener', class: 'small', text: r.page }) : null,
            h('dl', { class: 'row mt-2 mb-3' }, st.columns.map((c) => {
                const v = r.values[c.id]; if (v == null || v === '') return null;
                const f = fieldOf(c.id);
                const sg = f && f.type === 'signature' ? sig.validate(v).clean : null;
                const value = sg && sg.t
                    ? h('span', { dir: 'auto', class: 'border rounded bg-white px-2 py-1 d-inline-block fs-5 fst-italic', style: { fontFamily: '"Brush Script MT","Segoe Script",cursive' }, title: 'Typed signature', text: sg.t })   // typed by a visitor who could not draw: there is no picture to show
                    : sg
                        ? h('img', { src: sig.dataUri(sig.svg(sg)), alt: 'Signature', class: 'border rounded bg-white p-1', style: { maxWidth: '100%', maxHeight: '160px' } })
                        : h('span', { dir: 'auto', style: { whiteSpace: 'pre-wrap' }, text: String(v) });
                return [h('dt', { class: 'col-sm-4 small text-muted', text: labelOf(c) }), h('dd', { class: 'col-sm-8' }, value)];
            })),
            h('label', { class: 'form-label small', text: 'Status' }), statusSelect(r, (v) => { r.status = v; r._status = v; }),
            h('label', { class: 'form-label small mt-3', text: 'Note' }), noteBox);
        const email = Object.keys(r.values).map((id) => ({ f: fieldOf(id), v: r.values[id] })).find((x) => x.f && x.f.type === 'email');
        dialog('Submission', details, [
            isEditor ? null : { label: 'Delete', kind: 'outline-danger', onClick: async (close) => { if (!(await askConfirm('Delete this submission permanently?', { confirmText: 'Delete' }))) return false; close(); act(() => api({ action: 'delete', form: ctx.formId, ids: [r.id] }), 'Deleted'); return false; } },
            email ? { label: 'Reply', kind: 'outline-secondary', onClick: () => { location.href = 'mailto:' + encodeURIComponent(email.v); return false; } } : null,
            { label: 'Save', kind: 'primary', onClick: async () => {
                try {
                    if (r._status) await api({ action: 'setStatus', form: ctx.formId, ids: [r.id], status: r._status });
                    if ((r.notes || '') !== noteBox.value) await api({ action: 'setNote', form: ctx.formId, id: r.id, note: noteBox.value });
                    toast('Saved', 'success'); await refreshCounts(); await load();
                } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); return false; }
            } },
        ].filter(Boolean), { wide: true });
    }

    async function exportCsv() {
        try {
            const rows = []; let columns = st.columns, fields = st.fields;
            for (let offset = 0; offset < 100000; offset += 500) {          // every row (the script gives at most 500 at a time)
                const r = await api({ action: 'list', form: ctx.formId, status: st.status, q: st.q, limit: 500, offset });
                rows.push(...r.rows); columns = r.columns; fields = r.fields;
                if (offset + 500 >= r.total || !r.rows.length) break;
            }
            const byId = Object.fromEntries(fields.map((f) => [f.id, f]));
            const head = ['id', 'received', 'status', 'page', 'language', 'notes', ...columns.map(labelOf)];
            const lines = [head.map(csvCell).join(',')].concat(rows.map((r) => [r.id, r.time, r.status, r.page, r.lang, r.notes, ...columns.map((c) => cellText(byId[c.id], r.values[c.id]))].map(csvCell).join(',')));
            download(`${(form().name.replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '') || form().id || 'forms')}_${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');     // BOM: Arabic text opens correctly in Excel
            toast(`${rows.length} submissions exported`, 'success');
        } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); }
    }

    await load();
}
