/**
 * schema.js — the Forms plugin's form definition, shared by the builder (editor + exporter) and mirrored line for line by the Apps Script
 * (script/Schema.gs). The builder reads the definition out of a form block's markup (deriveForm); the script re-checks every submission against the
 * definition it was given (validateValues), so a page can never be trusted. tests/parity.test.js runs the same cases through both.
 *
 *   definition = { id, name, ok, redirect, fields: [{ id, type, label, required, options?, min?, max?, minLength?, maxLength? }] }
 *   values     = { [fieldId]: string | string[] | boolean }  →  cleaned { [fieldId]: string }
 */

export const FIELD_TYPES = ['text', 'textarea', 'email', 'phone', 'number', 'date', 'select', 'radio', 'checkboxes', 'checkbox', 'rating', 'url', 'hidden', 'signature'];
export const LIMITS = { fields: 60, options: 100, optionLen: 200, label: 120, name: 80, text: 500, textarea: 5000, hidden: 200, url: 500, ratingMax: 10 };

// eslint-disable-next-line no-control-regex -- NUL bytes are stripped from every answer, in the browser and (Util.gs clip_) in the script
const clip = (s, max) => { const t = String(s == null ? '' : s).replace(/\u0000/g, '').trim(); return t.length > max ? t.slice(0, max) : t; };
const AR_DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9' };

/** A short, safe id: a-z 0-9 _ - */
export function slugId(s, fallback = 'field') {
    const t = String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return t || fallback;
}

/** "٣٫١٤" / "3,14" / " 7 " → 3.14 / 3.14 / 7, or NaN. */
export function parseNum(v) {
    let s = String(v == null ? '' : v).trim().replace(/[٠-٩۰-۹]/g, (d) => AR_DIGITS[d]).replace(/٫/g, '.').replace(/٬/g, '');
    if (s.indexOf('.') === -1 && /^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
    else s = s.replace(/,/g, '');
    // eslint-disable-next-line security/detect-unsafe-regex -- number text: anchored, one optional group
    return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
const isPhone = (s) => /^\+?[\d\s().-]{5,30}$/.test(s) && (s.match(/\d/g) || []).length >= 5;
const isUrl = (s) => /^https?:\/\/[^\s]+$/i.test(s);
function isDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s + 'T00:00:00Z');
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** A web address, or a page on the same site ("thanks.html", "/thanks"): never another scheme ("javascript:") or "//host". */
export function safeRedirect(s) { return /^https?:\/\/[^\s]+$/i.test(s) || /^(?!\/\/)[^\s:\\]+$/.test(s); }

/** A clean definition (what the builder pushes and the script stores), or { error }. Never throws on untrusted input. */
export function normalizeDefinition(raw) {
    if (!raw || typeof raw !== 'object') return { error: 'bad-form' };
    const id = slugId(raw.id, '');
    if (!id) return { error: 'bad-form-id' };
    const seen = {};
    const fields = [];
    for (const f of (Array.isArray(raw.fields) ? raw.fields : []).slice(0, LIMITS.fields)) {
        if (!f || FIELD_TYPES.indexOf(f.type) === -1) continue;
        let fid = slugId(f.id, 'field');
        if (seen[fid]) { let n = 2; while (seen[fid + '-' + n]) n++; fid = fid + '-' + n; }
        seen[fid] = true;
        const out = { id: fid, type: f.type, label: clip(f.label, LIMITS.label) || fid, required: !!f.required };
        if (f.type === 'select' || f.type === 'radio' || f.type === 'checkboxes') {
            const opts = [];
            for (const o of (Array.isArray(f.options) ? f.options : []).slice(0, LIMITS.options)) { const v = clip(o, LIMITS.optionLen); if (v && opts.indexOf(v) === -1) opts.push(v); }
            if (!opts.length) continue;                                     // a choice field with no choices cannot be answered
            out.options = opts;
        }
        if (f.type === 'number' || f.type === 'date') {
            if (f.type === 'number') { const a = parseNum(f.min), b = parseNum(f.max); if (!isNaN(a)) out.min = a; if (!isNaN(b)) out.max = b; }
            else { const a = clip(f.min, 10), b = clip(f.max, 10); if (isDate(a)) out.min = a; if (isDate(b)) out.max = b; }
        }
        if (f.type === 'rating') { const m = Math.round(Number(f.max)); out.max = m >= 2 && m <= LIMITS.ratingMax ? m : 5; }
        if (f.type === 'text' || f.type === 'textarea') {
            const top = f.type === 'text' ? LIMITS.text : LIMITS.textarea;
            const mx = Math.round(Number(f.maxLength)), mn = Math.round(Number(f.minLength));
            if (mx >= 1 && mx <= top) out.maxLength = mx;
            if (mn >= 1 && mn <= (out.maxLength || top)) out.minLength = mn;
        }
        fields.push(out);
    }
    if (!fields.length) return { error: 'no-fields' };
    const def = { id, name: clip(raw.name, LIMITS.name) || 'Form', fields };
    const ok = clip(raw.ok, 300); if (ok) def.ok = ok;
    const redirect = clip(raw.redirect, 300); if (safeRedirect(redirect)) def.redirect = redirect;
    return def;
}

/**
 * Checks and cleans one submission against a (clean) definition. Returns { ok, values, errors }: `values` holds a string per answered field,
 * `errors` an error code per field ('required', 'bad-email', 'bad-phone', 'bad-number', 'range', 'bad-date', 'bad-option', 'bad-url', 'too-short', 'too-long', 'bad-rating').
 * Unknown ids in `input` are ignored. A signature is only checked for presence here (the script validates its stroke data).
 */
export function validateValues(def, input) {
    const values = {}, errors = {};
    input = input && typeof input === 'object' ? input : {};
    for (const f of def.fields) {
        const raw = input[f.id];
        let v = '';
        if (f.type === 'checkbox') {
            const on = raw === true || raw === 'true' || raw === 'yes' || raw === 'on' || raw === 1 || raw === '1';
            if (on) values[f.id] = 'yes'; else if (f.required) errors[f.id] = 'required';
            continue;
        }
        if (f.type === 'checkboxes') {
            const list = (Array.isArray(raw) ? raw : (raw == null || raw === '' ? [] : [raw])).map((x) => clip(x, LIMITS.optionLen));
            const picked = [];
            let bad = false;
            for (const o of list) { if (f.options.indexOf(o) === -1) { bad = true; break; } if (picked.indexOf(o) === -1) picked.push(o); }
            if (bad) { errors[f.id] = 'bad-option'; continue; }
            if (!picked.length) { if (f.required) errors[f.id] = 'required'; continue; }
            values[f.id] = picked.join(', ');
            continue;
        }
        const top = f.type === 'textarea' ? LIMITS.textarea : f.type === 'hidden' ? LIMITS.hidden : f.type === 'url' ? LIMITS.url : f.type === 'signature' ? 200000 : LIMITS.text;
        v = clip(Array.isArray(raw) ? raw.join(', ') : raw, top);
        if (v === '') { if (f.required) errors[f.id] = 'required'; continue; }
        switch (f.type) {
            case 'email': v = v.toLowerCase(); if (!isEmail(v)) { errors[f.id] = 'bad-email'; continue; } break;
            case 'phone': if (!isPhone(v)) { errors[f.id] = 'bad-phone'; continue; } break;
            case 'url': if (!isUrl(v)) { errors[f.id] = 'bad-url'; continue; } break;
            case 'number': {
                const n = parseNum(v);
                if (isNaN(n)) { errors[f.id] = 'bad-number'; continue; }
                if ((f.min != null && n < f.min) || (f.max != null && n > f.max)) { errors[f.id] = 'range'; continue; }
                v = String(n); break;
            }
            case 'date':
                if (!isDate(v)) { errors[f.id] = 'bad-date'; continue; }
                if ((f.min && v < f.min) || (f.max && v > f.max)) { errors[f.id] = 'range'; continue; }
                break;
            case 'select': case 'radio': if (f.options.indexOf(v) === -1) { errors[f.id] = 'bad-option'; continue; } break;
            case 'rating': { const n = parseNum(v); if (isNaN(n) || n !== Math.round(n) || n < 1 || n > (f.max || 5)) { errors[f.id] = 'bad-rating'; continue; } v = String(n); break; }
            case 'text': case 'textarea':
                if (f.minLength && v.length < f.minLength) { errors[f.id] = 'too-short'; continue; }
                if (f.maxLength && v.length > f.maxLength) { errors[f.id] = 'too-long'; continue; }
                break;
            default: break;
        }
        values[f.id] = v;
    }
    return { ok: !Object.keys(errors).length, values, errors };
}

// ── reading a definition out of a form block ──────────────────────────────────────────────────────────────────────────────

const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').replace(/\*+\s*$/, '').trim() : '');

function labelFor(el, doc) {
    const id = el.getAttribute('id');
    let l = id ? doc.querySelector('label[for="' + String(id).replace(/"/g, '') + '"]') : null;
    if (!l && el.closest) l = el.closest('label');
    if (!l && el.closest) { const chk = el.closest('.form-check'); l = chk && chk.querySelector('label'); }     // a radio / checkbox with its own label beside it, even when the id link was lost
    if (!l && el.closest) { const box = el.closest('[data-type="input"],[data-type="textarea"],[data-type="select"],[data-type="range"],.mb-3'); l = box && box.querySelector(':scope > label, :scope > .form-label'); }     // a label written above the field with no "for"
    return text(l) || el.getAttribute('aria-label') || '';
}

function groupLabel(el) {
    const fs = el.closest ? el.closest('fieldset') : null;
    const lg = fs && fs.querySelector('legend');
    if (lg) return text(lg);
    const box = el.closest ? el.closest('[data-type="radio"],[data-type="checkbox-group"],.mb-3') : null;       // builder blocks put the question in a .form-label above the options
    const first = box && box.querySelector(':scope > .form-label, :scope > label.form-label, :scope > legend');
    return text(first);
}

/**
 * Reads a <form> (or form block) into { def, marks }: the definition and, for every input, the field id it belongs to (the exporter writes them
 * as data-sjf-field so the page script knows which element is which). `form.getAttribute('data-sjf-id')` is the form's id.
 */
export function deriveForm(form) {
    const doc = form.ownerDocument;
    const used = {};
    const fields = [];
    const marks = [];
    const uniq = (base) => { let id = base, n = 2; while (used[id]) id = base + '-' + (n++); used[id] = true; return id; };
    const groups = {};
    const els = form.querySelectorAll('input, select, textarea, [data-type="signature"]');
    for (let i = 0; i < els.length; i++) {
        const el = els[i];
        if (el.getAttribute('data-type') === 'signature') {                                // the builder's own signature block (a picture until the page is exported): the exported page turns it into the real field
            if (el.querySelector('[data-sjsig-value]')) continue;
            const label = text(el.querySelector('label')) || 'Signature';
            const id = uniq(slugId(label, 'signature'));
            fields.push({ id, type: 'signature', label, required: el.classList.contains('sig-req') }); marks.push({ el, id });
            continue;
        }
        const name = el.getAttribute('name') || '';
        const type = (el.getAttribute('type') || el.tagName).toLowerCase();
        if (el.disabled || name === 'website' || name.indexOf('cf-turnstile') === 0 || ['submit', 'button', 'reset', 'image', 'file', 'password'].indexOf(type) !== -1) continue;
        if (type === 'hidden' && !el.hasAttribute('data-sjsig-value') && !el.hasAttribute('data-sjf-hidden')) continue;
        const req = el.hasAttribute('required');
        if (el.hasAttribute('data-sjsig-value')) {
            const wrap = el.closest('[data-sjsig]');
            const label = text(wrap && wrap.querySelector('label')) || labelFor(el, doc) || 'Signature';
            const id = uniq(slugId(label, 'signature'));
            fields.push({ id, type: 'signature', label, required: req }); marks.push({ el, id });
            continue;
        }
        if (type === 'radio' || type === 'checkbox') {
            const gname = name || 'group-' + i;
            const siblings = form.querySelectorAll('input[type="' + type + '"][name="' + gname.replace(/"/g, '') + '"]');
            if (type === 'checkbox' && siblings.length <= 1) {                       // one checkbox on its own: consent / yes-no
                const label = labelFor(el, doc) || name || 'Checkbox';
                const id = uniq(slugId(name || label, 'checkbox'));
                fields.push({ id, type: 'checkbox', label, required: req }); marks.push({ el, id });
                continue;
            }
            let g = groups[type + ':' + gname];
            if (!g) {
                const label = groupLabel(el) || (type === 'radio' ? 'Choice' : 'Options');
                const id = uniq(slugId(gname, 'choice'));
                g = groups[type + ':' + gname] = { id, type: type === 'radio' ? 'radio' : 'checkboxes', label, required: false, options: [] };
                fields.push(g);
            }
            const opt = labelFor(el, doc) || (el.getAttribute('value') !== 'on' && el.getAttribute('value')) || 'yes';   // the answer is what the visitor reads, not the hidden value ("Option A", not "a")
            if (g.options.indexOf(opt) === -1) g.options.push(opt);
            if (req) g.required = true;
            marks.push({ el, id: g.id, opt });
            continue;
        }
        const label = labelFor(el, doc) || el.getAttribute('placeholder') || name || 'Field';
        const id = uniq(slugId(name || label, 'field'));
        let ft = 'text';
        if (el.tagName === 'SELECT') ft = el.multiple ? 'checkboxes' : 'select';          // several answers: the same shape as a group of checkboxes
        else if (el.tagName === 'TEXTAREA') ft = 'textarea';
        else if (type === 'email') ft = 'email';
        else if (type === 'tel') ft = 'phone';
        else if (type === 'number') ft = 'number';
        else if (type === 'date') ft = 'date';
        else if (type === 'url') ft = 'url';
        else if (type === 'range') ft = 'number';                                   // a slider is a number between its own min and max (not a 1-5 rating)
        else if (type === 'hidden') ft = 'hidden';
        const f = { id, type: ft, label, required: req };
        if (ft === 'select' || el.tagName === 'SELECT') {
            f.options = [...el.querySelectorAll('option')].filter((o) => o.getAttribute('value') !== '' && (o.getAttribute('value') || o.textContent.trim())).map((o) => (o.textContent.trim() || o.getAttribute('value') || '').trim());
        }
        if (ft === 'number') { const rg = type === 'range'; const mn = el.getAttribute('min') ?? (rg ? '0' : null), mx = el.getAttribute('max') ?? (rg ? '100' : null); if (mn != null) f.min = mn; if (mx != null) f.max = mx; }
        if (ft === 'date') { if (el.getAttribute('min')) f.min = el.getAttribute('min'); if (el.getAttribute('max')) f.max = el.getAttribute('max'); }
        if (ft === 'text' || ft === 'textarea') { if (el.getAttribute('maxlength')) f.maxLength = el.getAttribute('maxlength'); if (el.getAttribute('minlength')) f.minLength = el.getAttribute('minlength'); }
        fields.push(f); marks.push({ el, id });
    }
    const def = normalizeDefinition({ id: form.getAttribute('data-sjf-id') || '', name: form.getAttribute('data-sjf-name') || 'Form', ok: form.getAttribute('data-sjf-ok') || '', redirect: form.getAttribute('data-sjf-redirect') || '', fields });
    const have = {}; if (!def.error) def.fields.forEach((f) => { have[f.id] = true; });
    return { def, marks: def.error ? [] : marks.filter((m) => have[m.id]) };
}
