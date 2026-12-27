/** ui.js — pieces every tab shares: the form picker and the empty state. */
import { h } from './dom.js';

/** The picker every tab shows at the top: which form you are looking at. */
export function formPicker(ctx, onChange) {
    const forms = ctx.info.forms;
    if (forms.length <= 1) return h('strong', { class: 'sjf-formname', text: forms[0] ? forms[0].name : '' });
    return h('select', { class: 'form-select form-select-sm sjf-formpick', 'aria-label': 'Form', onchange: (e) => { ctx.formId = e.target.value; onChange(); } },
        forms.map((f) => h('option', { value: f.id, selected: f.id === ctx.formId, text: `${f.name} (${f.counts.total || 0})` })));
}

/** What to show before the first form exists. */
export function emptyState(ctx) {
    const found = ctx.boot.forms && ctx.boot.forms.getDefinitions ? ctx.boot.forms.getDefinitions() : null;
    return h('div', { class: 'card card-body text-center text-muted' },
        h('i', { class: 'bi bi-ui-checks-grid fs-1' }),
        h('h5', { class: 'mt-2', text: 'No forms yet' }),
        h('p', { class: 'small mb-2', text: 'In the builder, select a Form block on a page, open “Sitastic Forms” in its settings panel and switch on “Send the answers to my Forms sheet”. Publish, and the form appears here.' }),
        found && (found.conflicts.length || found.skipped.length) ? h('p', { class: 'small text-warning', text: 'Some forms in your pages cannot be sent yet: open the Sitastic Forms panel of those forms to see why.' }) : null);
}
