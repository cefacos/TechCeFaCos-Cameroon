/*
 * Prefetch: loads the page a visitor is about to open, so it appears almost at once. A plain script (not a module) shipped with the published site as assets/prefetch.js.
 *   data-prefetch="hover"     the link is pointed at or focused (a short pause, so passing over links costs nothing); a touch starts it at once
 *   data-prefetch="viewport"  links that stay in view for a moment
 * It does nothing in data-saver mode or on a slow connection, only follows links inside the site, and stops after a handful of pages.
 */
(function () {
    try {
        const me = document.currentScript, mode = (me && me.getAttribute('data-prefetch')) || 'hover';
        if (mode === 'off' || !document.head || !document.querySelector) return;
        const conn = navigator.connection || {};
        if (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || '')) return;
        const seen = {}, MAX = 12, here = location.pathname + location.search;
        let count = 0;

        function target(a) {
            if (!a || !a.href || a.hasAttribute('download') || (a.target && a.target !== '_self') || a.getAttribute('data-no-prefetch') !== null) return '';
            let u;
            try { u = new URL(a.href, location.href); } catch (_e) { return ''; }
            if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.origin !== location.origin) return '';
            if (u.pathname + u.search === here) return '';                       // this page (or a jump to a part of it)
            if (/\.[a-z0-9]{2,5}$/i.test(u.pathname) && !/\.html?$/i.test(u.pathname)) return '';       // a file (pdf, zip, picture …), not a page
            return u.href.split('#')[0];
        }
        function load(url) {
            if (!url || seen[url] || count >= MAX) return;
            seen[url] = 1; count++;
            const l = document.createElement('link');
            l.rel = 'prefetch'; l.href = url; l.as = 'document';
            document.head.appendChild(l);
        }

        if (mode === 'viewport') {
            if (!('IntersectionObserver' in window)) return;
            const timers = new WeakMap();
            const io = new IntersectionObserver(function (entries) {
                entries.forEach(function (en) {
                    if (en.isIntersecting) {
                        timers.set(en.target, setTimeout(function () { load(target(en.target)); io.unobserve(en.target); }, 800));
                    } else if (timers.has(en.target)) { clearTimeout(timers.get(en.target)); }
                });
            });
            Array.prototype.forEach.call(document.querySelectorAll('a[href]'), function (a) { if (target(a)) io.observe(a); });
            return;
        }

        let wait = null;
        function over(e) {
            const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
            const url = target(a);
            if (!url) return;
            clearTimeout(wait);
            wait = setTimeout(function () { load(url); }, 65);
        }
        function out() { clearTimeout(wait); }
        document.addEventListener('mouseover', over, { passive: true });
        document.addEventListener('focusin', over);
        document.addEventListener('mouseout', out, { passive: true });
        document.addEventListener('touchstart', function (e) {
            const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
            load(target(a));
        }, { passive: true });
    } catch (_e) { /* a failed prefetch must never disturb the page */ }
})();
