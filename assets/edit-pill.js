/*
 * "Edit with Builder": a small button on the published pages, shown only in a browser where the site's owner signed in on /admin/ (that sign-in
 * leaves the ready-made editor link in this browser's storage, see rememberOwnerEdit in shell.js). Visitors have nothing stored, so they see nothing
 * and the page does not shift. The page's own id comes from <meta name="sj-page">; the editor link (which holds the owner's Drive helper address)
 * is never written into the pages, only read from the owner's own browser. Plain script: it runs on every page of the site.
 */
(function () {
    try {
        if (window.top !== window.self) return;                                       // not inside the builder's preview or anyone's frame
        const raw = localStorage.getItem('sj-owner-edit');
        if (!raw) return;
        const d = JSON.parse(raw);
        if (!d || typeof d.link !== 'string' || !(d.until > Date.now())) return;       // remembered for a limited time
        const meta = document.querySelector('meta[name="sj-page"]');
        const id = meta && meta.getAttribute('content');
        if (!id || !/^[\w-]{1,80}$/.test(id)) return;
        const u = new URL(d.link);
        const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
        if (!(u.protocol === 'https:' || (u.protocol === 'http:' && local))) return;
        const q = new URLSearchParams(u.hash.replace(/^#/, ''));
        if (q.get('open') !== 'latest' || !/^[A-Za-z0-9_-]{8,80}$/.test(q.get('site') || '') ||
            !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(q.get('script') || '')) return;
        q.set('page', id);
        u.hash = q.toString();
        try { if (sessionStorage.getItem('sj-edit-pill-off') === '1') return; } catch (_e) { /* no memory of a closed button: show it */ }

        const ar = /^ar/i.test(document.documentElement.getAttribute('lang') || '');
        const label = ar ? 'تحرير في Sitastic Builder' : 'Edit with Builder';
        const box = document.createElement('div');
        box.className = 'sj-edit-pill';
        box.style.cssText = 'position:fixed;bottom:16px;inset-inline-end:16px;z-index:2147483000;display:flex;align-items:center;gap:2px;' +
            'background:#1e293b;color:#fff;border-radius:999px;box-shadow:0 4px 16px rgba(0,0,0,.3);font:600 13px/1 system-ui,-apple-system,Segoe UI,sans-serif;direction:' + (ar ? 'rtl' : 'ltr');
        const a = document.createElement('a');
        a.href = u.href; a.target = '_blank'; a.rel = 'noopener';
        a.textContent = '✎ ' + label;
        a.style.cssText = 'color:#fff;text-decoration:none;padding:10px 6px 10px 14px;padding-inline:14px 6px';
        const x = document.createElement('button');
        x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', ar ? 'إخفاء' : 'Hide');
        x.style.cssText = 'all:unset;cursor:pointer;color:#cbd5e1;font-size:18px;padding:6px 12px 8px 6px;padding-inline:6px 12px';
        x.addEventListener('click', function () { try { sessionStorage.setItem('sj-edit-pill-off', '1'); } catch (_e) { /* hidden for this page only */ } box.remove(); });
        box.append(a, x);
        const st = document.createElement('style');
        st.textContent = '@media print{.sj-edit-pill{display:none!important}}';
        document.head.append(st);
        document.body.append(box);
    } catch (_e) { /* a failed button must never disturb the page */ }
})();
