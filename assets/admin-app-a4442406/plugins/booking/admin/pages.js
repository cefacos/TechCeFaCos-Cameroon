/**
 * pages.js — the site's booking pages as cards: what each one books, and the way into the builder. Owner only, and only inside the builder:
 * pages are part of the site project, which the builder hands over as `boot.pages` = { list, create, design, siteUrl }.
 */
import { h, toast } from '../../contact/admin/dom.js';
import { modal } from './modal.js';
import { statTile, statTiles } from '../../shared/tiles.js';

export async function pagesView(root, ctx) {
    const { api, boot } = ctx;
    const builder = boot.pages;
    const cfg = await api({ action: 'adminConfig' });
    const services = cfg.services, agents = cfg.agents.filter((a) => a.id);
    const serviceName = (id) => services.find((s) => s.id === id)?.name || 'a removed service';
    const agentName = (id) => agents.find((a) => a.id === id)?.name || 'a removed specialist';
    const offers = (b) => (b.service ? serviceName(b.service) : 'All services') + (b.agent ? ` with ${agentName(b.agent)}` : '');
    const stats = h('div'), box = h('div');

    async function copyLink(url) {
        try { await navigator.clipboard.writeText(url); toast('Link copied', 'success'); }
        catch (_) { toast(url, 'info'); }
    }

    function newPage() {
        const choice = { service: '', agent: '', menu: true };
        let menuTouched = false;
        const note = h('div', { class: 'small text-muted mt-2' });
        const menu = h('input', { class: 'form-check-input me-1', type: 'checkbox', checked: true, onchange: (e) => { choice.menu = e.target.checked; menuTouched = true; } });
        const changed = () => {
            if (!menuTouched) { choice.menu = !choice.service && !choice.agent; menu.checked = choice.menu; }          // the main page belongs in the menu, a special one usually not
            const same = builder.list().find((p) => p.blocks.some((b) => b.service === choice.service && b.agent === choice.agent));
            note.textContent = same ? `“${same.name}” already offers this. You can still make another.` : '';
        };
        const select = (label, key, all, items) => h('label', { class: 'd-block small mb-2' }, h('span', { class: 'd-block fw-semibold', text: label }),
            h('select', { class: 'form-select form-select-sm', 'aria-label': label, onchange: (e) => { choice[key] = e.target.value; changed(); } },
                h('option', { value: '', text: all }), items.map((x) => h('option', { value: x.id, text: x.name }))));
        changed();
        modal('New booking page', h('div', null,
            select('Service', 'service', 'All services (the customer chooses)', services),
            select('Specialist', 'agent', 'Anyone (the customer chooses)', agents),
            h('label', { class: 'small' }, menu, 'Add it to the site menu'), note),
        [{ label: 'Cancel' }, { label: 'Create page', kind: 'primary', onClick: () => {
            try {
                builder.create({ ...choice, serviceName: choice.service ? serviceName(choice.service) : '', agentName: choice.agent ? agentName(choice.agent) : '' });
                paint();
                toast('Page created. Publish your site to put it live.', 'success');
            } catch (e) { toast(e.message, 'danger'); return false; }
        } }]);
    }

    const fact = (icon, text) => h('div', { class: 'sjbk-fact', title: text }, h('i', { class: 'bi bi-' + icon }), h('span', { dir: 'auto', text }));

    function pageCard(p) {
        const url = builder.siteUrl ? builder.siteUrl + p.path : '';
        const what = [...new Set(p.blocks.map(offers))].join(' · ');
        return h('div', { class: 'sjbk-card sjbk-pagecard' },
            h('div', { class: 'sjbk-card-head p-3' }, h('span', { class: 'sjbk-thumb' }, h('i', { class: 'bi bi-file-earmark-text', 'aria-hidden': 'true' })),
                h('div', { class: 'sjbk-card-id' }, h('div', { class: 'fw-semibold sjbk-card-name', dir: 'auto', text: p.name }),
                    h('div', { class: 'small text-muted', text: p.path }),
                    h('span', { class: 'badge ' + (p.published ? 'text-bg-success' : 'text-bg-secondary'), text: p.published ? 'Published' : 'Draft' }),
                    p.article ? h('span', { class: 'badge text-bg-info ms-1', text: 'Article' }) : null)),
            h('div', { class: 'sjbk-facts' }, fact('calendar-check', what), fact('list', p.inMenu ? 'In the menu' : 'Not in a menu')),
            h('div', { class: 'd-flex gap-1 flex-wrap px-3 pb-3 mt-auto' },
                h('button', { type: 'button', class: 'btn btn-sm btn-primary', onclick: () => builder.design(p.id) }, h('i', { class: 'bi bi-brush me-1' }), 'Design in builder'),
                url ? h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', title: url, onclick: () => copyLink(url) }, h('i', { class: 'bi bi-link-45deg me-1' }), 'Copy link') : null));
    }

    function paint() {
        const list = builder.list();
        const own = new Set(list.flatMap((p) => p.blocks.map((b) => b.service)));
        const without = services.filter((s) => s.active !== false && !own.has(s.id)).length;
        stats.replaceChildren(statTiles(statTile('file-earmark-text', 'blue', 'Booking pages', list.length, 'with a booking form'),
            statTile('globe', 'teal', 'Published', list.filter((p) => p.published).length, 'go live when you publish'),
            statTile('list', 'violet', 'In a menu', list.filter((p) => p.inMenu).length, 'visitors can find them'),
            statTile('tags', 'slate', 'Services without own page', without, 'still on the all-services page')));
        box.replaceChildren(list.length ? h('div', { class: 'sjbk-cards' }, ...list.map(pageCard)) : h('p', { class: 'text-muted small', text: 'No booking page yet. Make the first one below: visitors book on it.' }));
    }

    root.replaceChildren(h('div', { class: 'sjbk-page' },
        h('h5', { class: 'mb-3', text: 'Pages' }),
        stats, box,
        h('div', { class: 'mt-3' }, h('button', { type: 'button', class: 'btn btn-outline-primary btn-sm', onclick: newPage }, h('i', { class: 'bi bi-plus-lg me-1' }), 'New booking page')),
        h('p', { class: 'small text-muted mt-3', text: builder.siteUrl ? 'A page is part of your site: publish the site to put changes live. To rename or delete a page, use Pages in the builder.'
            : 'A page is part of your site: publish the site to put changes live. To rename or delete a page, use Pages in the builder. Set your site address (Settings → Domain) to copy page links here.' })));
    paint();
}
