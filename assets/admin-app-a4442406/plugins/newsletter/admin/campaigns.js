/** campaigns.js — campaign list with live progress, and the composer (Markdown + live preview + test send). */
import { h, toast, dialog, fmtDate } from './dom.js';

import { askConfirm } from './dialog.js';
const BADGE = { draft: 'secondary', sending: 'primary', paused: 'warning', sent: 'success', cancelled: 'dark' };
const LANGS = [['all', 'Everyone'], ['en', 'English readers'], ['ar', 'العربية']];

export async function campaignsView(root, ctx) {
    const { api, info } = ctx;
    const list = h('div');
    let timer = null;

    root.replaceChildren(h('div', { class: 'd-flex justify-content-between align-items-center mb-3' },
        h('div', { class: 'small text-muted', text: `${info.counts?.confirmed || 0} confirmed subscribers · sending with ${info.settings.provider === 'gmail' ? 'Gmail' : info.settings.provider}` }),
        h('button', { class: 'btn btn-primary btn-sm', text: '+ New campaign', onclick: () => compose(null) })), list);

    async function load() {
        let campaigns;
        try { campaigns = (await api({ action: 'campaigns' })).campaigns; } catch (e) { if (timer) clearInterval(timer); throw e; }
        paint(campaigns);
        const busy = campaigns.some((c) => c.status === 'sending');
        if (busy && !timer) timer = setInterval(() => { if (document.body.contains(root)) load().catch(() => {}); else clearInterval(timer); }, 12000);
        if (!busy && timer) { clearInterval(timer); timer = null; }
    }

    const act = async (action, id, msg) => { try { await api({ action, id }); toast(msg, 'success'); await load(); } catch (e) { if (e.name === 'AuthError') throw e; toast(e.message, 'danger'); } };

    function paint(campaigns) {
        if (!campaigns.length) { list.replaceChildren(h('div', { class: 'card card-body text-center text-muted', text: 'No campaigns yet. Write your first newsletter.' })); return; }
        list.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'table-responsive' }, h('table', { class: 'table align-middle mb-0' },
            h('thead', null, h('tr', null, ['Subject', 'Status', 'Progress', 'Updated', ''].map((x) => h('th', { text: x })))),
            h('tbody', null, campaigns.map((c) => {
                const pct = c.total ? Math.round((c.sent + c.failed + c.skipped) / c.total * 100) : 0;
                return h('tr', null,
                    h('td', null, h('div', { class: 'fw-semibold', dir: 'auto', text: c.subject }), h('div', { class: 'small text-muted', text: (c.lang === 'all' ? 'Everyone' : c.lang) + (c.format === 'html' ? ' · designed email' : '') })),
                    h('td', null, h('span', { class: 'badge text-bg-' + (BADGE[c.status] || 'light'), text: c.status })),
                    h('td', { style: { minWidth: '170px' } }, c.total ? [h('div', { class: 'progress', style: { height: '8px' } }, h('div', { class: 'progress-bar', style: { width: pct + '%' } })),
                        h('div', { class: 'small text-muted', text: `${c.sent} sent of ${c.total}${c.failed ? ` · ${c.failed} failed` : ''}${c.skipped ? ` · ${c.skipped} skipped` : ''}` }),
                        c.lastError && c.status !== 'sent' ? h('div', { class: 'small text-warning', text: c.lastError }) : null] : h('span', { class: 'text-muted small', text: '—' })),
                    h('td', { class: 'small text-nowrap', text: fmtDate(c.finishedAt || c.startedAt || c.createdAt) }),
                    h('td', { class: 'text-end text-nowrap' },
                        c.status === 'draft' ? h('button', { class: 'btn btn-sm btn-outline-primary me-1', text: 'Edit & send', onclick: () => compose(c.id) }) : null,
                        c.status === 'sending' ? h('button', { class: 'btn btn-sm btn-outline-warning me-1', text: 'Pause', onclick: () => act('pause', c.id, 'Paused') }) : null,
                        c.status === 'paused' ? h('button', { class: 'btn btn-sm btn-outline-primary me-1', text: 'Resume', onclick: () => act('resume', c.id, 'Resumed') }) : null,
                        c.status === 'sending' || c.status === 'paused' ? h('button', { class: 'btn btn-sm btn-outline-danger me-1', text: 'Cancel', onclick: async () => { if (await askConfirm('Stop this campaign? People who did not get it yet will not receive it.', { confirmText: 'Stop campaign', cancelText: 'Keep sending' })) act('cancel', c.id, 'Cancelled'); } }) : null,
                        c.status !== 'sending' ? h('button', { class: 'btn btn-sm btn-outline-secondary', text: 'Delete', onclick: async () => { if (await askConfirm('Delete this campaign?', { confirmText: 'Delete' })) act('campaignDelete', c.id, 'Deleted'); } }) : null));
            }))))));
    }

    async function compose(id) {
        const f = { id, subject: '', body: '', lang: 'all', format: 'md', html: '', text: '', designId: '' };
        if (id) {
            const c = (await api({ action: 'campaign', id })).campaign;
            Object.assign(f, { subject: c.subject, lang: c.lang, format: c.format === 'html' ? 'html' : 'md', body: c.body || '', html: c.html || '', text: c.text || '', designId: c.designId || '' });
        }
        const designs = ctx.boot?.designs || null;                                  // only inside the builder: designs live in the site project
        const canDesign = !!designs || f.format === 'html';
        const preview = h('iframe', { class: 'sjn-preview', sandbox: '', title: 'Preview' });
        let t = null;
        const refreshPreview = () => {
            clearTimeout(t);
            t = setTimeout(async () => {
                try {
                    if (f.format === 'html' && !f.html) { preview.srcdoc = ''; return; }
                    const lang = f.lang === 'all' ? 'en' : f.lang;
                    const r = await api(f.format === 'html' ? { action: 'preview', format: 'html', subject: f.subject, html: f.html, text: f.text, lang } : { action: 'preview', subject: f.subject, body: f.body, lang });
                    preview.srcdoc = r.html;
                } catch (_) { /* preview is best-effort */ }
            }, 500);
        };
        const subject = h('input', { class: 'form-control', placeholder: 'Subject line', value: f.subject, maxlength: 150, dir: 'auto', oninput: (e) => { f.subject = e.target.value; } });
        const lang = h('select', { class: 'form-select form-select-sm', style: { maxWidth: '220px' }, onchange: (e) => { f.lang = e.target.value; refreshPreview(); } }, LANGS.map(([v, l]) => h('option', { value: v, text: l, selected: v === f.lang })));
        const area = h('textarea', { class: 'form-control sjn-editor', rows: 16, dir: 'auto', placeholder: 'Hello {name},\n\nWrite your newsletter here…', oninput: (e) => { f.body = e.target.value; refreshPreview(); }, text: f.body });
        const help = h('details', { class: 'small text-muted mt-2' }, h('summary', { text: 'Formatting help' }),
            h('pre', { class: 'mb-0 mt-1', text: '# Heading   ## Smaller heading\n**bold**  *italic*\n[link text](https://example.com)\n![alt](https://example.com/photo.jpg)\n[[Button text|https://example.com]]\n- bullet list\n> quote\n---  (divider)\n{name} = the subscriber’s name' }));

        // ── content: write it here, or use a design made in the builder ──
        const content = h('div');
        const designBox = h('div');
        const warnBox = h('div');
        const say = (msg, kind = 'warning') => warnBox.replaceChildren(...(msg ? [h('div', { class: `alert alert-${kind} py-2 small mb-2`, text: msg })] : []));
        const showWarnings = (list) => warnBox.replaceChildren(...(list || []).map((w) => h('div', { class: 'alert alert-warning py-1 px-2 small mb-1', text: w.text + (w.count > 1 ? ` (${w.count}×)` : '') })));

        async function useDesign(designId) {
            try {
                const r = await designs.render(designId);
                Object.assign(f, { designId, html: r.html, text: r.text });
                if (!f.subject.trim()) { f.subject = r.subject || r.name || ''; subject.value = f.subject; }
                showWarnings(r.warnings);
                paintDesign();
                refreshPreview();
            } catch (e) { say(e.message, 'danger'); }
        }
        async function newDesign() {
            const f2 = { name: '' };
            const nm = h('input', { class: 'form-control', placeholder: 'For example: October news', oninput: (e) => { f2.name = e.target.value; } });
            dialog('New email design', h('div', null, h('p', { class: 'small text-muted', text: 'It opens in the builder, ready with a headline, text, a button and two columns. Change anything you like, then come back here to send it.' }), nm),
                [{ label: 'Cancel', kind: 'light' }, { label: 'Create and open', kind: 'primary', onClick: async () => {
                    try {
                        const d = await designs.create(f2.name.trim() || 'Newsletter');
                        await useDesign(d.id);
                        if (!f.subject.trim()) { f.subject = f2.name.trim() || 'Newsletter'; subject.value = f.subject; }
                        await save();
                        designs.edit(d.id, f.id);
                    } catch (e) { if (e.name === 'AuthError') throw e; toast(saveError(e), 'danger'); return false; }
                } }]);
        }
        function paintDesign() {
            const list = designs ? designs.list() : [];
            const sel = h('select', { class: 'form-select form-select-sm', onchange: async (e) => { if (e.target.value) await useDesign(e.target.value); } },
                h('option', { value: '', text: list.length ? 'Choose a design…' : 'No designs yet' }),
                list.map((d) => h('option', { value: d.id, text: d.name, selected: d.id === f.designId })));
            designBox.replaceChildren(designs
                ? h('div', null,
                    h('p', { class: 'small text-muted mb-2', text: 'Design the email in the builder with the same editor you use for pages. It is converted to email-safe code when you pick it here.' }),
                    h('div', { class: 'd-flex flex-wrap gap-2 align-items-center mb-2' }, h('div', { style: { minWidth: '220px', flex: '1' } }, sel),
                        h('button', { class: 'btn btn-sm btn-outline-primary', text: '+ New design', onclick: newDesign }),
                        f.designId && list.some((d) => d.id === f.designId) ? h('button', { class: 'btn btn-sm btn-outline-secondary', text: 'Edit in the builder', onclick: async () => {
                            try { if (!f.subject.trim()) { toast('Write a subject line first', 'warning'); return; } await save(); designs.edit(f.designId, f.id); } catch (e) { if (e.name === 'AuthError') throw e; toast(saveError(e), 'danger'); }
                        } }) : null,
                        f.designId && list.some((d) => d.id === f.designId) ? h('button', { class: 'btn btn-sm btn-outline-secondary', text: 'Refresh', title: 'Read the design again after you changed it', onclick: () => useDesign(f.designId) }) : null),
                    ...(f.html ? [] : [h('div', { class: 'small text-muted', text: 'Pick a design or create a new one to see it here.' })]))
                : h('div', { class: 'alert alert-info small', text: 'This campaign was designed in the builder. Open the newsletter from the builder to change the design; you can still change the subject and who gets it, send a test, and send it.' }));
        }
        const paintContent = () => {
            if (f.format === 'html') { paintDesign(); content.replaceChildren(designBox, warnBox); }
            else content.replaceChildren(h('label', { class: 'form-label small mt-2', text: 'Message' }), area, help);
        };
        const modeBtn = (value, label) => h('button', { type: 'button', class: 'btn btn-sm ' + (f.format === value ? 'btn-primary' : 'btn-outline-secondary'), text: label, onclick: async () => {
            if (f.format === value) return;
            f.format = value; say(''); paintMode(); paintContent();
            if (value === 'html' && f.designId && designs) await useDesign(f.designId);
            refreshPreview();
        } });
        const modeBar = h('div', { class: 'btn-group mt-3', role: 'group', 'aria-label': 'How to write the email' });
        const paintMode = () => modeBar.replaceChildren(modeBtn('md', 'Write it here'), modeBtn('html', 'Use a design from the builder'));
        paintMode(); paintContent();
        if (f.format === 'html' && f.designId && designs && designs.list().some((d) => d.id === f.designId)) useDesign(f.designId);          // changes made in the builder since the last visit

        const body = h('div', { class: 'row g-3' },
            h('div', { class: 'col-lg-6' }, h('label', { class: 'form-label small', text: 'Subject' }), subject,
                h('div', { class: 'd-flex align-items-center gap-2 mt-2' }, h('label', { class: 'form-label small mb-0', text: 'Send to' }), lang),
                canDesign ? modeBar : null, content,
                h('div', { class: 'small text-muted mt-2', text: 'Every email automatically gets an unsubscribe link, and your postal address if you saved one. No tracking is added.' })),
            h('div', { class: 'col-lg-6' }, h('div', { class: 'small text-muted mb-1', text: 'Preview' }), preview));

        const save = async () => {
            const r = await api({ action: 'campaignSave', campaign: { id: f.id, subject: f.subject, lang: f.lang, format: f.format, ...(f.format === 'html' ? { html: f.html, text: f.text, designId: f.designId } : { body: f.body }) } });
            f.id = r.id; return r.id;
        };
        refreshPreview();
        const dlg = dialog(id ? 'Edit campaign' : 'New campaign', body, [
            { label: 'Close', kind: 'light' },
            { label: 'Save draft', kind: 'outline-secondary', onClick: async () => { try { await save(); toast('Draft saved', 'success'); await load(); } catch (e) { if (e.name === 'AuthError') throw e; toast(saveError(e), 'danger'); return false; } return false; } },
            { label: 'Send me a test', kind: 'outline-primary', onClick: async () => {
                try { await save(); const r = await api({ action: 'test', id: f.id }); toast('Test sent to ' + r.to, 'success'); } catch (e) { if (e.name === 'AuthError') throw e; toast(saveError(e), 'danger'); } return false;
            } },
            { label: 'Send to subscribers…', kind: 'primary', onClick: async () => {
                try {
                    await save();
                    const noAddress = info.settings && !String(info.settings.address || '').trim();
                    if (noAddress && !await askConfirm('You have not added a postal address.\n\nThe anti-spam laws of the US (CAN-SPAM), Canada (CASL), the UK and the EU expect the sender\'s address or contact details in every marketing email. Sending without one can break those laws and get your mail marked as spam.\n\nThe unsubscribe link is still added to every email.', { confirmText: 'Send anyway, I take responsibility', cancelText: 'Go back' })) return false;       // a strong warning, not a block: the owner decides
                    const n = info.counts?.confirmed || 0;
                    if (!await askConfirm(`Send "${f.subject}" to ${f.lang === 'all' ? 'all ' + n : 'the matching'} confirmed subscribers?\n\nSending starts now. You can pause or cancel it from the list.`)) return false;
                    const r = await api({ action: 'start', id: f.id, noAddress: !!noAddress });
                    toast(`Sending to ${r.total} subscribers`, 'success'); await load();
                } catch (e) { if (e.name === 'AuthError') throw e; toast(saveError(e), 'danger'); return false; }
            } },
        ], { wide: true });
        return dlg;
    }

    const MESSAGES = { subject: 'Please write a subject.', body: 'Please write a message (or pick a design).', 'too-big': 'This design is too large for one email. Remove some content or pictures.', address: 'Add your postal address in Settings first (required in every email).', 'no-recipients': 'There are no confirmed subscribers to send to.', provider: 'Finish the sender setup in Settings first.' };
    function saveError(e) { const m = /\((.*?)\)\./.exec(e.message || ''); return (m && MESSAGES[m[1]]) || e.message; }

    await load();
    if (ctx.boot?.resume?.campaignId) { const back = ctx.boot.resume.campaignId; ctx.boot.resume = null; try { await compose(back); } catch (_) { /* the campaign is gone: stay on the list */ } }
}
