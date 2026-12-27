/**
 * collect.js — builder side: finds every form that is switched on for Sitastic Forms in the site's pages and reads its definition (schema.js deriveForm),
 * so the definitions can be pushed to the owner's script. Pure reading; nothing is changed.
 *
 * A form block carries data-sjf (switched on) and data-sjf-id (assigned when it was switched on). Two blocks may share an id on purpose (the same
 * enquiry form on several pages feeding one sheet) when their fields are identical; if they differ, the id is reported as a conflict and neither is pushed.
 */
import { deriveForm } from './schema.js';

const same = (a, b) => JSON.stringify(a.fields) === JSON.stringify(b.fields);
// The same two rules as js/team_records.js (recId) and js/collection_model.js (titleOf), repeated here: this file is also shipped with the /admin/ page, which has neither
const recId = (id) => String(id == null ? '' : id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
function titleOf(col, item) {
    const fields = (col.fields || []).filter((f) => !f.private), key = (fields.find((f) => f.key === 'title' && f.type === 'text') || fields.find((f) => f.type === 'text'))?.key;
    return (key && String(item.values?.[key] ?? '').trim()) || item.slug || '';
}
const emails = (list) => [...new Set(list.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean))].sort();

/** The people a page or content item belongs to on a shared project: who made it, and the Editors assigned to it. */
function peopleOf(team, thing) {
    const id = recId(thing.id);
    return emails([team.owners?.[id], ...(thing.editors || []), ...(team.assigned?.[id] || [])]);
}

/** The site's Admin and Editor users, as the script needs them (only the owner's builder may send this). */
export function teamForScript(site) {
    const of = (role) => emails((site?.authors || []).filter((a) => a.role === role).map((a) => a.email));
    return { managers: of('admin'), editors: of('editor') };
}

/** @returns {{ forms: object[], conflicts: {id:string, names:string[]}[], skipped: {page:string, why:string}[] }} */
export function collectForms(site, parse = (html) => new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')) {
    const byId = new Map();
    const conflicts = new Map();
    const skipped = [];
    for (const page of site?.pages || []) {
        if (page.status === 'draft' || typeof page.state !== 'string' || !page.state.includes('data-sjf')) continue;
        const doc = parse(page.state);
        for (const form of doc.querySelectorAll('form[data-sjf]')) {
            const { def } = deriveForm(form);
            if (def.error) { skipped.push({ page: page.name || page.slug || page.id, why: def.error === 'no-fields' ? 'has no fields yet' : 'has no form id' }); continue; }
            const have = byId.get(def.id);
            if (!have) byId.set(def.id, { def, pages: [page.name || page.slug || page.id] });
            else if (same(have.def, def)) have.pages.push(page.name || page.slug || page.id);
            else { const c = conflicts.get(def.id) || { id: def.id, names: [...have.pages] }; c.names.push(page.name || page.slug || page.id); conflicts.set(def.id, c); continue; }
            if (site.team) addPeople(site, page, byId.get(def.id));
        }
    }
    for (const id of conflicts.keys()) byId.delete(id);
    // Not a shared project: nothing is said about people, so the script keeps what it has
    const forms = [...byId.values()].map((x) => (x.agents ? { ...x.def, agents: emails([...x.agents]), items: x.items } : x.def));
    return { forms, conflicts: [...conflicts.values()], skipped };
}

/** Adds the page's people to the form. A content type's item page stands for all its items: each item keeps its own people. */
function addPeople(site, page, entry) {
    entry.agents ||= new Set();
    entry.items ||= {};
    peopleOf(site.team, page).forEach((e) => entry.agents.add(e));
    for (const col of site.collections || []) {
        const base = (site.pages || []).find((p) => p.id === col.itemPageId);          // the design page and its translations
        if (!base || (page.id !== base.id && !Object.values(base.translations || {}).includes(page.id))) continue;
        for (const item of col.items || []) {
            const agents = peopleOf(site.team, item);
            if (agents.length) entry.items[recId(item.id)] = { label: String(titleOf(col, item) || item.id).slice(0, 80), agents };
        }
    }
}

/** One-line description for toasts and the admin: "2 forms sent" / what stopped the others. */
export function describeSync(result, found) {
    const bits = [];
    const n = result?.saved?.length || 0;
    if (n) bits.push(`${n} form${n === 1 ? '' : 's'} sent to your script`);
    for (const c of found.conflicts) bits.push(`“${c.id}” is used by different forms on ${c.names.join(', ')} — give one of them a new form id`);
    for (const k of found.skipped) bits.push(`the form on ${k.page} ${k.why}`);
    for (const k of result?.skipped || []) bits.push(`“${k.id}” was refused (${k.code})`);
    return bits.join('; ') || 'No forms are switched on for Sitastic Forms yet.';
}
