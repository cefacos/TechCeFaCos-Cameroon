/**
 * console.js — the chat console: conversations on one side, the open conversation and a reply box on the other, and the settings.
 * One file for both homes: the builder's dashboard (a modal, Google sign-in) and the stand-alone admin.html (Firebase Google sign-in). The home passes
 * `boot.auth` = { signIn(container) → Promise, getToken() → string | Promise<string>, signOut?() }, so this file knows nothing about how the person signed in.
 *
 * mountConsole(container, boot) → dispose()
 *   boot = { url, auth, lang?: 'en'|'ar', embed?: '<script …>' (shown in Settings), devToken? }
 * Everything typed by visitors is put on the page with textContent only.
 */

const T = {
    en: {
        title: 'Live chat', signin: 'Sign in to read and answer your visitors\' messages.', signingIn: 'Signing in…', denied: 'This Google account is not allowed. Ask the owner to add it under Settings → Admins.',
        retry: 'Sign in again', open: 'Open', archived: 'Archived', spam: 'Spam', search: 'Search conversations…', none: 'No conversations here yet.', pick: 'Choose a conversation on the left.',
        visitor: 'Visitor', reply: 'Type a reply… (Enter to send, Shift+Enter for a new line)', send: 'Send', archive: 'Archive', unarchive: 'Move back to Open', markSpam: 'Mark as spam', notSpam: 'Not spam',
        del: 'Delete…', delAsk: 'Delete this conversation and all its messages for good? This cannot be undone.', sent: 'Reply sent.', failed: 'Could not complete that. Please try again.', unreach: 'Could not reach your chat script. If you have just installed or updated it, open its web address once and approve the new permissions (Review permissions → Allow), then try again. Otherwise check your connection.', busy: 'The script is busy — try again.',
        settings: 'Settings', back: 'Back', save: 'Save settings', saved: 'Settings saved.', alerts: 'Sound', desktop: 'Desktop alerts', desktopOn: 'Desktop alerts are on.', desktopOff: 'Desktop alerts are blocked in your browser.',
        newMsg: 'New chat message', signout: 'Sign out', online: 'Connected', offline: 'Connection lost — retrying…',
        s_general: 'General', siteName: 'Site name', notify: 'E-mail me when a new conversation starts', notifyEmails: 'Send those e-mails to (comma separated, empty = me)', retention: 'Delete conversations idle for more than (days, 0 = keep)',
        s_widget: 'Chat window', color: 'Colour (#rrggbb, empty = the site colour)', position: 'Side of the screen', right: 'Reading-end side (right; left on Arabic pages)', left: 'Reading-start side', askEmail: 'Ask for an e-mail address with the first message',
        yes: 'Optional field', no: 'No', wTitle: 'Title', wGreeting: 'Greeting', wAway: 'Message after the first message (e.g. “we are away until 9”)', english: 'English', arabic: 'Arabic',
        s_safety: 'Protection against spam', ts: 'Cloudflare Turnstile — site key', tsSecret: 'Cloudflare Turnstile — secret key', tsSet: 'A secret key is saved (leave empty to keep it; type “-” to remove it).', maxThreads: 'New conversations per hour (all visitors)', maxMsgs: 'Messages per 10 minutes (all visitors)',
        tsTest: 'Test the check', tsTesting: 'Asking Cloudflare…', tsOk: 'Cloudflare accepts the secret key saved in this chat.', tsBad: 'Cloudflare says the secret key saved in this chat is wrong. In the builder open Settings → Keys, paste the “Secret key” of your Turnstile widget (not the site key), then switch the check off, save, switch it on and save again.',
        tsNone: 'This chat has no secret key yet. Open this page from the builder, switch the check on and save.', tsDown: 'Could not reach Cloudflare just now. Try again in a moment.', tsUnknown: 'Cloudflare answered in a way this test does not know.', tsFail: 'The test could not run: the chat script may need to be installed again.',
        tsSwitch: 'Ask visitors to pass Cloudflare Turnstile before their first message', tsBuilder: 'Uses the Turnstile keys saved in the builder (Settings → Keys → Spam protection). Publish again is not needed.', tsPage: 'The Turnstile keys are saved in the builder (Settings → Keys → Spam protection) and shared by every plugin. Switch it on here; the key is sent from the builder.', tsNoKeys: 'Save your Turnstile keys in the builder first (Settings → Keys → Spam protection).', spamNote: 'Please turn Turnstile on. Without a robot check, bots can open hundreds of fake conversations a day. It is free.', fbKey: 'Firebase web API key (for the stand-alone /admin/ page)', fbHint: 'Set by the Admin page installer. Leave empty to keep the /admin/ page off for this plugin.', convs: 'Conversations',
        s_team: 'Who can sign in', admins: 'Other Google accounts (comma separated)', ownerOnly: 'Only the owner can change this list.', s_data: 'Your data', sheet: 'Open the spreadsheet', cleanNow: 'Clean up now', cleaned: 'conversations removed.', embed: 'Embed code', copy: 'Copy', copied: 'Copied.',
    },
    ar: {
        title: 'المحادثة المباشرة', signin: 'سجّل الدخول لقراءة رسائل زوّارك والرد عليها.', signingIn: 'جارٍ تسجيل الدخول…', denied: 'هذا الحساب غير مسموح به. اطلب من المالك إضافته من الإعدادات ← المشرفون.',
        retry: 'سجّل الدخول مرة أخرى', open: 'مفتوحة', archived: 'مؤرشفة', spam: 'مزعجة', search: 'ابحث في المحادثات…', none: 'لا توجد محادثات هنا بعد.', pick: 'اختر محادثة من القائمة.',
        visitor: 'زائر', reply: 'اكتب ردّك… (Enter للإرسال، Shift+Enter لسطر جديد)', send: 'إرسال', archive: 'أرشفة', unarchive: 'إعادة إلى المفتوحة', markSpam: 'تحديد كمزعجة', notSpam: 'ليست مزعجة',
        del: 'حذف…', delAsk: 'حذف هذه المحادثة وكل رسائلها نهائياً؟ لا يمكن التراجع.', sent: 'تم إرسال الرد.', failed: 'تعذّر إتمام ذلك. حاول مرة أخرى.', unreach: 'تعذّر الوصول إلى سكربت الدردشة. إن كنت قد ثبّته أو حدّثته للتو فافتح عنوانه مرة واحدة ووافق على الأذونات الجديدة (مراجعة الأذونات ← السماح) ثم حاول مجدداً. وإلا تحقق من اتصالك.', busy: 'النظام مشغول — حاول مرة أخرى.',
        settings: 'الإعدادات', back: 'رجوع', save: 'حفظ الإعدادات', saved: 'تم حفظ الإعدادات.', alerts: 'الصوت', desktop: 'إشعارات سطح المكتب', desktopOn: 'إشعارات سطح المكتب مفعّلة.', desktopOff: 'إشعارات سطح المكتب محظورة في متصفحك.',
        newMsg: 'رسالة جديدة في المحادثة', signout: 'تسجيل الخروج', online: 'متصل', offline: 'انقطع الاتصال — جارٍ إعادة المحاولة…',
        s_general: 'عام', siteName: 'اسم الموقع', notify: 'أرسل لي بريداً عند بدء محادثة جديدة', notifyEmails: 'أرسل هذه الرسائل إلى (مفصولة بفواصل، فارغ = أنا)', retention: 'احذف المحادثات الخاملة لأكثر من (أيام، 0 = احتفظ)',
        s_widget: 'نافذة المحادثة', color: 'اللون (#rrggbb، فارغ = لون الموقع)', position: 'جهة الشاشة', right: 'جهة نهاية القراءة (يمين؛ يسار في الصفحات العربية)', left: 'جهة بداية القراءة', askEmail: 'اطلب البريد الإلكتروني مع الرسالة الأولى',
        yes: 'حقل اختياري', no: 'لا', wTitle: 'العنوان', wGreeting: 'الترحيب', wAway: 'رسالة بعد الرسالة الأولى (مثلاً «نعود التاسعة صباحاً»)', english: 'الإنجليزية', arabic: 'العربية',
        s_safety: 'الحماية من الرسائل المزعجة', ts: 'Cloudflare Turnstile — مفتاح الموقع', tsSecret: 'Cloudflare Turnstile — المفتاح السري', tsSet: 'يوجد مفتاح سري محفوظ (اتركه فارغاً للإبقاء عليه؛ اكتب «-» لإزالته).', maxThreads: 'محادثات جديدة في الساعة (كل الزوار)', maxMsgs: 'رسائل في 10 دقائق (كل الزوار)',
        tsTest: 'اختبار التحقق', tsTesting: 'جارٍ سؤال Cloudflare…', tsOk: 'يقبل Cloudflare المفتاح السري المحفوظ في هذه الدردشة.', tsBad: 'يقول Cloudflare إن المفتاح السري المحفوظ في هذه الدردشة غير صحيح. افتح في المنشئ الإعدادات ← المفاتيح، والصق «Secret key» الخاص بأداة Turnstile (وليس مفتاح الموقع)، ثم أوقف التحقق واحفظ، ثم شغّله واحفظ مرة أخرى.',
        tsNone: 'لا يوجد مفتاح سري في هذه الدردشة بعد. افتح هذه الصفحة من المنشئ وشغّل التحقق ثم احفظ.', tsDown: 'تعذّر الوصول إلى Cloudflare الآن. حاول بعد قليل.', tsUnknown: 'أجاب Cloudflare بطريقة لا يعرفها هذا الاختبار.', tsFail: 'تعذّر تشغيل الاختبار: قد تحتاج دردشة الموقع إلى إعادة التثبيت.',
        tsSwitch: 'اطلب من الزوّار اجتياز التحقق Cloudflare Turnstile قبل أول رسالة', tsBuilder: 'يستخدم مفاتيح Turnstile المحفوظة في المنشئ (الإعدادات ← المفاتيح ← الحماية من الرسائل المزعجة).', tsPage: 'مفاتيح Turnstile محفوظة في المنشئ (الإعدادات ← المفاتيح ← الحماية من الرسائل المزعجة) وتشترك فيها كل الإضافات. فعّله هنا، وسيرسل المنشئ المفتاح.', tsNoKeys: 'احفظ مفاتيح Turnstile في المنشئ أولاً (الإعدادات ← المفاتيح ← الحماية من الرسائل المزعجة).', spamNote: 'يُرجى تفعيل Turnstile. بدون التحقق من أنك لست روبوتًا قد تفتح الروبوتات مئات المحادثات الوهمية يوميًا. وهو مجاني.', fbKey: 'مفتاح Firebase (لصفحة /admin/ المستقلة)', fbHint: 'يضبطه مثبّت صفحة الإدارة. اتركه فارغًا لإبقاء صفحة /admin/ مغلقة لهذه الإضافة.', convs: 'المحادثات',
        s_team: 'من يمكنه الدخول', admins: 'حسابات Google أخرى (مفصولة بفواصل)', ownerOnly: 'المالك فقط يستطيع تغيير هذه القائمة.', s_data: 'بياناتك', sheet: 'فتح جدول البيانات', cleanNow: 'نظّف الآن', cleaned: 'محادثة محذوفة.', embed: 'كود التضمين', copy: 'نسخ', copied: 'تم النسخ.',
    },
};

function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k === 'value') el.value = v;
        else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
}

export class AuthError extends Error { constructor() { super('auth'); this.name = 'AuthError'; } }

/** `onAuthFail` runs when the script refuses the sign-in, so a remembered token can be dropped and the sign-in button comes back. */
export function createApi(url, getToken, onAuthFail) {
    return async function call(body) {
        const idToken = await getToken();
        let res;
        try { res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, idToken }) }); }
        catch (_) { const e = new Error('network'); e.code = 'network'; throw e; }
        let data;
        try { data = await res.json(); } catch (_) { const e = new Error('answer'); e.code = 'network'; throw e; }
        if (data && data.code === 'auth') { try { onAuthFail && onAuthFail(); } catch (_) { /* nothing to drop */ } throw new AuthError(); }
        if (!data || !data.ok) { const e = new Error((data && data.code) || 'failed'); e.code = data && data.code; throw e; }
        return data;
    };
}

export function mountConsole(container, boot) {
    const lang = boot.lang || (/^ar\b/i.test(document.documentElement.lang || '') ? 'ar' : 'en');
    const t = T[lang] || T.en;
    const call = createApi(boot.url, () => boot.auth.getToken(), () => boot.auth.invalidate && boot.auth.invalidate());
    let disposed = false, timer = 0, threads = [], counts = {}, filter = 'open', query = '', active = null, activeMsgs = [], seen = {}, since = 0, gv = '', info = null;
    let sound = (() => { try { return localStorage.getItem('sjlc_sound') !== '0'; } catch (_) { return true; } })();
    let knownUnread = null, failing = false;
    const root = container;
    root.classList.add('sjlc'); root.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');

    // ── helpers ──────────────────────────────────────────────────────────────────
    if (/^#[0-9a-f]{6}$/i.test((boot.theme && boot.theme.accent) || '')) root.style.setProperty('--c', boot.theme.accent);        // the site's own accent colour
    const avatar = (th, big) => { const nm = name(th); let hash = 0; for (const ch of (th.email || th.visitorId || nm)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0; return h('span', { class: 'sjlc-avatar' + (big ? ' sjlc-avatar-lg' : ''), style: `background:hsl(${hash % 360} 45% 42%)`, 'aria-hidden': 'true' }, (Array.from(nm.replace(/^[^\p{L}\p{N}]+/u, ''))[0] || '?').toUpperCase()); };
    const name = (th) => th.name || th.email || `${t.visitor} ${th.visitorId.slice(-5).toUpperCase()}`;
    const when = (ms) => { try { const d = new Date(ms), now = new Date(); const day = d.toDateString() === now.toDateString(); return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : undefined, day ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' }).format(d); } catch (_) { return ''; } };
    const flash = (msg, bad) => { const n = h('div', { class: 'sjlc-toast' + (bad ? ' sjlc-bad' : ''), role: 'status' }, msg); root.append(n); setTimeout(() => n.remove(), 3200); };
    // An in-page question (browsers may block the native box). Resolves true on "yes".
    const ask = (msg) => (boot.confirm ? boot.confirm(msg) : new Promise((resolve) => {
        const dlg = h('dialog', { class: 'sjlc-dialog' }), yes = h('button', { type: 'button', class: 'sjlc-btn sjlc-danger' }, t.del.replace('…', '')), no = h('button', { type: 'button', class: 'sjlc-btn' }, t.back);
        let out = false;
        yes.addEventListener('click', () => { out = true; dlg.close(); }); no.addEventListener('click', () => dlg.close());
        dlg.addEventListener('close', () => { dlg.remove(); resolve(out); });
        dlg.append(h('p', null, msg), h('div', { class: 'sjlc-row' }, no, yes)); root.append(dlg);
        if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
        no.focus();
    }));
    const errText = (e) => (e && e.code === 'busy' ? t.busy : e && e.code === 'network' ? t.unreach : t.failed);
    const beep = () => { try { const c = new (window.AudioContext || window.webkitAudioContext)(); if (c.state === 'suspended') c.resume(); const o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.value = 0.06; o.start(); o.stop(c.currentTime + 0.14); setTimeout(() => c.close(), 400); } catch (_) { /* no sound */ } };

    // ── sign-in ──────────────────────────────────────────────────────────────────
    function showSignIn(message) {
        clearTimeout(timer);
        const box = h('div', { class: 'sjlc-signin-box' });
        root.replaceChildren(h('div', { class: 'sjlc-signin' }, h('h2', null, t.title), h('p', null, message || t.signin), box));
        boot.auth.signIn(box).then(() => start(), (e) => {
            if (disposed) return;
            // no automatic second attempt: a failed load waits for the person to ask again
            box.replaceChildren(h('p', { class: 'text-danger small' }, e && e.message ? e.message : t.failed), h('button', { type: 'button', class: 'btn btn-outline-primary btn-sm', onclick: () => showSignIn() }, 'Try again'));
        });
    }

    /** After a reinstall the script has no secret: when the builder has the check on, send it again (owner only; nothing else changes). Same rule as plugins/shared/turnstile-sync.js — this file has no imports because it also ships stand-alone. */
    async function resendTurnstileSecret() {
        const ts = boot && boot.turnstile, st = (info && info.settings) || {};
        if (!info || !info.owner || !ts || !ts.enabled || !ts.secret || !ts.siteKey || st.hasTurnstileSecret) return;
        try { await call({ action: 'saveSettings', settings: { turnstile: true, turnstileSiteKey: ts.siteKey, turnstileSecret: ts.secret } }); st.turnstile = true; st.hasTurnstileSecret = true; }
        catch (e) { if (e instanceof AuthError) throw e; }
    }

    async function start() {
        try { info = await call({ action: 'info' }); await resendTurnstileSecret(); }
        catch (e) { if (e instanceof AuthError) return showSignIn(t.denied); return showSignIn(errText(e)); }
        build();
        await refresh(true);
        loop();
    }

    // ── layout ───────────────────────────────────────────────────────────────────
    const el = {};
    function build() {
        el.list = h('div', { class: 'sjlc-threads', role: 'list' });
        el.folders = h('nav', { class: 'sjlc-folders', 'aria-label': t.convs });
        el.search = h('input', { class: 'sjlc-search', type: 'search', placeholder: t.search, 'aria-label': t.search, oninput: (e) => { query = e.target.value.trim().toLowerCase(); renderThreads(); } });
        el.pane = h('div', { class: 'sjlc-pane' });
        el.status = h('span', { class: 'sjlc-conn' }, t.online);
        el.listTitle = h('div', { class: 'sjlc-listtitle' });
        const soundBtn = h('button', { type: 'button', class: 'sjlc-folder', 'aria-pressed': String(sound), onclick: () => { sound = !sound; try { localStorage.setItem('sjlc_sound', sound ? '1' : '0'); } catch (_) { /* session only */ } soundBtn.setAttribute('aria-pressed', String(sound)); soundBtn.lastChild.textContent = t.alerts; soundBtn.firstChild.textContent = sound ? '🔔' : '🔕'; if (sound) beep(); } }, h('span', { class: 'sjlc-ico' }, sound ? '🔔' : '🔕'), h('span', { class: 'sjlc-fname' }, t.alerts));
        const deskBtn = h('button', { type: 'button', class: 'sjlc-folder', onclick: async () => { if (!('Notification' in window)) return; const p = await Notification.requestPermission(); flash(p === 'granted' ? t.desktopOn : t.desktopOff, p !== 'granted'); } }, h('span', { class: 'sjlc-ico' }, '🖥'), h('span', { class: 'sjlc-fname' }, t.desktop));
        el.foot = h('div', { class: 'sjlc-folders-foot' }, soundBtn, 'Notification' in window ? deskBtn : null,
            info && info.owner ? h('button', { type: 'button', class: 'sjlc-folder', onclick: showSettings }, h('span', { class: 'sjlc-ico' }, '⚙'), h('span', { class: 'sjlc-fname' }, t.settings)) : null,          // the settings are the owner's; Sound and Desktop alerts (this browser) stay for everybody
            boot.auth.signOut ? h('button', { type: 'button', class: 'sjlc-folder', onclick: async () => { await boot.auth.signOut(); showSignIn(); } }, h('span', { class: 'sjlc-ico' }, '⎋'), h('span', { class: 'sjlc-fname' }, t.signout)) : null,
            info && info.email ? h('div', { class: 'sjlc-who' }, info.email) : null, el.status);
        const side = h('div', { class: 'sjlc-side' }, h('div', { class: 'sjlc-listbar' }, el.listTitle), el.search, el.list);
        el.main = h('div', { class: 'sjlc-main' }, el.folders, side, el.pane);
        root.replaceChildren(el.main);
        renderTabs(); renderPane();
        setView('list');
    }
    function setView(v) { el.main.setAttribute('data-view', v); }

    function renderTabs() {
        const FOLDERS = [['open', t.open, '💬'], ['archived', t.archived, '🗂'], ['spam', t.spam, '🚫']];
        el.listTitle.textContent = (FOLDERS.find(([k]) => k === filter) || FOLDERS[0])[1];
        el.folders.replaceChildren(h('div', { class: 'sjlc-folders-head' }, t.title),
            ...FOLDERS.map(([k, label, ico]) => h('button', { type: 'button', class: 'sjlc-folder' + (filter === k ? ' sjlc-on' : ''), 'aria-pressed': String(filter === k), onclick: () => { filter = k; gv = ''; active = null; renderTabs(); renderPane(); refresh(true); setView('list'); } },
                h('span', { class: 'sjlc-ico' }, ico), h('span', { class: 'sjlc-fname' }, label), counts[k] ? h('span', { class: 'sjlc-count' + (k === 'open' && counts.unread ? ' sjlc-count-new' : '') }, k === 'open' && counts.unread ? counts.unread : counts[k]) : null)),
            h('div', { class: 'sjlc-folders-spacer' }), el.foot);
    }

    function renderThreads() {
        const shown = threads.filter((th) => !query || [name(th), th.email, th.last, th.page].join(' ').toLowerCase().includes(query));
        if (!shown.length) { el.list.replaceChildren(h('p', { class: 'sjlc-empty' }, t.none)); return; }
        el.list.replaceChildren(...shown.map((th) => h('button', { type: 'button', role: 'listitem', class: 'sjlc-thread' + (active === th.visitorId ? ' sjlc-on' : '') + (th.unread ? ' sjlc-unread' : ''), onclick: () => openThread(th.visitorId) },
            avatar(th),
            h('span', { class: 'sjlc-tmain' },
                h('span', { class: 'sjlc-trow' }, h('span', { class: 'sjlc-tname' }, name(th), th.unread ? h('span', { class: 'sjlc-dot', 'aria-label': String(th.unread) }, th.unread) : null), h('span', { class: 'sjlc-time' }, when(th.updated))),
                h('span', { class: 'sjlc-last' }, th.last)))));
    }

    function renderPane() {
        const th = threads.find((x) => x.visitorId === active) || (active ? { visitorId: active, status: filter } : null);
        if (!th) { el.pane.replaceChildren(h('div', { class: 'sjlc-placeholder' }, t.pick)); return; }
        el.msgs = h('div', { class: 'sjlc-msgs', role: 'log', 'aria-live': 'polite' });
        el.input = h('textarea', { class: 'sjlc-input', rows: '1', placeholder: t.reply, 'aria-label': t.reply, maxlength: '2000', onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendReply(); } },
            oninput: (e) => { e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px'; } });
        const link = th.page ? h('a', { href: th.page, target: '_blank', rel: 'noopener noreferrer', class: 'sjlc-page' }, (() => { try { return new URL(th.page).pathname || '/'; } catch (_) { return th.page; } })()) : null;
        const act = (label, status) => h('button', { type: 'button', class: 'sjlc-btn', onclick: async () => { try { await call({ action: 'setStatus', visitorIds: [active], status }); active = null; gv = ''; await refresh(true); renderPane(); setView('list'); } catch (e) { flash(errText(e), true); } } }, label);
        el.pane.replaceChildren(
            h('div', { class: 'sjlc-phead' },
                h('button', { type: 'button', class: 'sjlc-btn sjlc-backbtn', onclick: () => setView('list') }, '‹ ' + t.back),
                avatar(th, true),
                h('div', null, h('strong', null, name(th)), th.email && th.name ? h('span', { class: 'sjlc-mail' }, ' · ' + th.email) : null, link ? h('div', null, link) : null),
                h('span', { class: 'sjlc-grow' }),
                th.status === 'archived' || th.status === 'spam' ? act(t.unarchive, 'open') : act(t.archive, 'archived'),
                th.status === 'spam' ? null : act(t.markSpam, 'spam'),
                h('button', { type: 'button', class: 'sjlc-btn sjlc-danger', onclick: async () => { const target = active; if (!(await ask(t.delAsk))) return; try { await call({ action: 'delete', visitorIds: [target] }); if (active === target) active = null; gv = ''; await refresh(true); renderPane(); setView('list'); } catch (e) { flash(errText(e), true); } } }, t.del)),
            el.msgs,
            h('div', { class: 'sjlc-reply' }, el.input, h('button', { type: 'button', class: 'sjlc-send', onclick: sendReply }, t.send)));
        activeMsgs.forEach(addMsg);
    }

    function addMsg(m) {
        if (!el.msgs) return;
        const mine = m.sender === 'admin';
        const node = h('div', { class: 'sjlc-m ' + (mine ? 'sjlc-m-admin' : 'sjlc-m-visitor') }, m.message, h('time', null, when(m.ts) + (mine && m.by ? ' · ' + m.by.split('@')[0] : '')));
        el.msgs.append(node);
        el.msgs.scrollTop = el.msgs.scrollHeight;
        return node;
    }

    // ── data ─────────────────────────────────────────────────────────────────────
    async function openThread(vid) {
        active = vid; activeMsgs = []; seen = {}; since = 0;
        renderThreads(); renderPane(); setView('pane');
        try {
            const r = await call({ action: 'messages', visitorId: vid });
            if (active !== vid) return;          // another conversation was opened while this one was loading: its messages do not belong on screen now
            r.messages.forEach((m) => { seen[m.id] = true; activeMsgs.push(m); since = Math.max(since, m.ts); addMsg(m); });
            await call({ action: 'markRead', visitorId: vid }); gv = '';
            if (active !== vid) return;
            const th = threads.find((x) => x.visitorId === vid); if (th) th.unread = 0;
            renderThreads(); el.input && el.input.focus();
        } catch (e) { if (e instanceof AuthError) return showSignIn(t.denied); flash(errText(e), true); }
    }

    async function pullActive(msgs) {
        if (!active) return;
        const list = msgs || (await call({ action: 'messages', visitorId: active, since })).messages;
        let gotVisitor = false;
        list.forEach((m) => { if (seen[m.id]) return; seen[m.id] = true; activeMsgs.push(m); since = Math.max(since, m.ts); addMsg(m); if (m.sender === 'visitor') gotVisitor = true; });
        if (gotVisitor && document.hasFocus() && !document.hidden) call({ action: 'markRead', visitorId: active }).catch(() => {});
    }

    async function sendReply() {
        const text = el.input.value.trim();
        if (!text || !active) return;
        el.input.value = ''; el.input.style.height = 'auto';
        const vid = active;          // the conversation this reply belongs to, whatever is open when the answer comes back
        const pending = addMsg({ sender: 'admin', message: text, ts: Date.now() });        // shown at once, confirmed when the script answers
        if (pending) pending.classList.add('sjlc-pending');
        try {
            const r = await call({ action: 'reply', visitorId: active, message: text });
            if (pending) pending.remove();
            if (active !== vid) { gv = ''; refresh(true); return; }
            if (!seen[r.message.id]) { seen[r.message.id] = true; activeMsgs.push(r.message); since = Math.max(since, r.message.ts); addMsg(r.message); }
            gv = ''; refresh(true);
        } catch (e) { if (pending) pending.remove(); if (active === vid) { if (!el.input.value) el.input.value = text; } else flash(errText(e) + ' — ' + text.slice(0, 60), true); if (e instanceof AuthError) return showSignIn(t.denied); flash(errText(e), true); }
    }

    let refreshSeq = 0;
    async function refresh(force, wait = 0) {
        const f = filter, a = active, mine = ++refreshSeq;
        const r = await call({ action: 'threads', status: filter, v: force ? '' : gv, wait: force ? 0 : wait, active: active || undefined, since });
        if (f !== filter || (force && mine !== refreshSeq)) return;       // the folder changed (or a newer request was made: leaving a folder and coming back) while this answer was on its way
        failing = false; el.status.textContent = t.online; el.status.classList.remove('sjlc-off');
        if (r.unchanged) return;
        gv = r.v; threads = r.threads; counts = r.counts || counts;
        if (active) { const th = threads.find((x) => x.visitorId === active); if (th && th.unread && document.hasFocus() && !document.hidden) { th.unread = 0; call({ action: 'markRead', visitorId: active }).catch(() => {}); } }
        renderTabs(); renderThreads();
        // Counted by the script over every open conversation, so the alert does not depend on which folder is on screen.
        const unread = Number(counts.unreadMsgs) || 0;
        if (knownUnread !== null && unread > knownUnread) alertNew(counts.newest);
        knownUnread = unread;
        document.title = (unread ? `(${unread}) ` : '') + (boot.title || t.title);
        if (active) await pullActive(a === active ? r.activeMessages : undefined);     // the extra messages belong to the conversation that was open when asking
    }

    /** Sound always (when on); a desktop alert when the page is in the background or the new message is in another conversation than the one on screen. */
    function alertNew(newest) {
        if (sound) beep();
        const away = document.hidden || !document.hasFocus() || (newest && active !== newest.visitorId);
        if (!('Notification' in window) || Notification.permission !== 'granted' || !away) return;
        try {
            const n = new Notification((newest && newest.name) || t.newMsg, { body: (newest && newest.last) || '', tag: 'sjlc-' + ((newest && newest.visitorId) || 'chat'), renotify: true });
            n.onclick = () => { try { window.focus(); n.close(); } catch (_) { /* ignore */ } if (newest && newest.visitorId && !disposed) { filter = 'open'; openThread(newest.visitorId); } };
        } catch (_) { /* some browsers need a service worker */ }
    }
    // Browsers only allow the permission question after a click, so it is asked once, on the first click in the console.
    if ('Notification' in window && Notification.permission === 'default') {
        const ask = () => { root.removeEventListener('click', ask); try { Notification.requestPermission().catch(() => {}); } catch (_) { /* old browsers use a callback */ } };
        root.addEventListener('click', ask);
    }

    let lastSeenV = '';
    function loop(soon) {
        if (disposed) return;
        clearTimeout(timer);
        // The script keeps this request waiting (up to 20 s) and answers when anything changes, so a new message shows up about a second after it was sent.
        timer = setTimeout(async () => {
            const began = Date.now();
            let held = false;
            try { await refresh(false, 20); held = Date.now() - began > 3000 || gv !== lastSeenV; }
            catch (e) { if (e instanceof AuthError) return showSignIn(t.denied); failing = true; el.status.textContent = t.offline; el.status.classList.add('sjlc-off'); }
            lastSeenV = gv;
            loop(held && !failing);
        }, soon ? 200 : document.hidden ? 20000 : failing ? 10000 : 4000);
    }

    // ── settings ─────────────────────────────────────────────────────────────────
    async function showSettings() {
        let cur;
        try { cur = (await call({ action: 'info' })).settings; } catch (e) { return flash(errText(e), true); }
        const owner = info.owner;
        const f = {};
        const field = (key, label, value, opts = {}) => {
            const input = opts.options
                ? h('select', { id: 'sjlc-' + key }, opts.options.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value) }, l)))
                : opts.area ? h('textarea', { id: 'sjlc-' + key, rows: '2', value }) : h('input', { id: 'sjlc-' + key, type: opts.type || 'text', value, placeholder: opts.placeholder || '' });
            if (opts.check) { input.type = 'checkbox'; input.checked = !!value; }
            f[key] = input;
            return h('label', { class: 'sjlc-field' }, h('span', null, label), input, opts.hint ? h('small', null, opts.hint) : null);
        };
        const w = cur.widget || {};
        const embedBox = boot.embed ? h('div', { class: 'sjlc-embed' }, h('h3', null, t.embed), h('textarea', { readonly: true, rows: '4', value: boot.embed }),
            h('button', { type: 'button', class: 'sjlc-btn', onclick: async () => { try { await navigator.clipboard.writeText(boot.embed); flash(t.copied); } catch (_) { /* select manually */ } } }, t.copy)) : null;
        const csv = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
        // Spam protection. In the builder and on the /admin/ page the keys belong to the SITE (Settings → Keys): here is only the switch. The stand-alone package
        // (boot.keys === 'local') has no builder, so it keeps typing the keys here.
        const localKeys = boot.keys === 'local';
        const safetyFields = (c) => {
            const out = c.turnstile ? [] : [h('div', { class: 'sjlc-note sjlc-warn' }, t.spamNote)];          // asking to turn it on only while it is off
            if (localKeys) out.push(field('tsKey', t.ts, c.turnstileSiteKey), field('tsSecret', t.tsSecret, '', { hint: c.hasTurnstileSecret ? t.tsSet : '' }));
            else out.push(field('turnstile', t.tsSwitch, c.turnstile, { check: true, hint: boot.turnstile ? (boot.turnstile.siteKey ? t.tsBuilder : t.tsNoKeys) : t.tsPage }));
            const tsOut = h('small', { role: 'status', 'aria-live': 'polite' });
            const tsBtn = h('button', { type: 'button', class: 'sjlc-btn', onclick: async () => {                    // asks the chat script, which asks Cloudflare whether the saved secret key is a real one
                tsBtn.disabled = true; tsOut.textContent = t.tsTesting;
                try { const r = await call({ action: 'turnstileTest' }); tsOut.textContent = ({ 'secret-ok': t.tsOk, 'bad-secret': t.tsBad, 'no-secret': t.tsNone, unreachable: t.tsDown })[r.state] || t.tsUnknown; }
                catch (_) { tsOut.textContent = t.tsFail; } finally { tsBtn.disabled = false; }
            } }, t.tsTest);
            out.push(h('div', { class: 'sjlc-field' }, tsBtn, tsOut));
            out.push(field('maxNewThreadsPerHour', t.maxThreads, c.maxNewThreadsPerHour, { type: 'number' }), field('maxPer10min', t.maxMsgs, c.maxPer10min, { type: 'number' }));
            return out;
        };
        el.pane.replaceChildren(h('div', { class: 'sjlc-settings' },
            h('div', { class: 'sjlc-phead' }, h('button', { type: 'button', class: 'sjlc-btn', onclick: () => { renderPane(); setView(active ? 'pane' : 'list'); } }, '‹ ' + t.back), h('strong', null, t.settings)),
            h('div', { class: 'sjlc-form' },
                h('h3', null, t.s_general),
                field('siteName', t.siteName, cur.siteName),
                field('notify', t.notify, cur.notify, { check: true }),
                field('notifyEmails', t.notifyEmails, (cur.notifyEmails || []).join(', ')),
                field('retentionDays', t.retention, cur.retentionDays, { type: 'number' }),
                h('h3', null, t.s_widget),
                field('color', t.color, w.color, { placeholder: '#2563eb' }),
                field('position', t.position, w.position, { options: [['right', t.right], ['left', t.left]] }),
                field('askEmail', t.askEmail, w.askEmail, { options: [['optional', t.yes], ['off', t.no]] }),
                field('titleEn', `${t.wTitle} (${t.english})`, w.title && w.title.en), field('titleAr', `${t.wTitle} (${t.arabic})`, w.title && w.title.ar),
                field('greetEn', `${t.wGreeting} (${t.english})`, w.greeting && w.greeting.en, { area: true }), field('greetAr', `${t.wGreeting} (${t.arabic})`, w.greeting && w.greeting.ar, { area: true }),
                field('awayEn', `${t.wAway} (${t.english})`, w.away && w.away.en, { area: true }), field('awayAr', `${t.wAway} (${t.arabic})`, w.away && w.away.ar, { area: true }),
                h('h3', null, t.s_safety),
                ...safetyFields(cur),
                ...(owner ? [h('h3', null, t.s_team),                                  // who may sign in is the owner's: an agent does not even see the list
                    field('admins', t.admins, (cur.admins || []).join(', ')),
                    !localKeys ? field('firebaseApiKey', t.fbKey, cur.firebaseApiKey || '', { placeholder: 'AIza…', hint: t.fbHint }) : null] : []),
                h('button', { type: 'button', class: 'sjlc-send', onclick: async () => {
                    const patch = { siteName: f.siteName.value, notify: f.notify.checked, notifyEmails: csv(f.notifyEmails.value), retentionDays: f.retentionDays.value,
                        maxNewThreadsPerHour: f.maxNewThreadsPerHour.value, maxPer10min: f.maxPer10min.value,
                        widget: { color: f.color.value, position: f.position.value, askEmail: f.askEmail.value, title: { en: f.titleEn.value, ar: f.titleAr.value }, greeting: { en: f.greetEn.value, ar: f.greetAr.value }, away: { en: f.awayEn.value, ar: f.awayAr.value } } };
                    if (localKeys) { patch.turnstileSiteKey = f.tsKey.value; if (f.tsSecret.value) patch.turnstileSecret = f.tsSecret.value === '-' ? '' : f.tsSecret.value; }
                    else {
                        patch.turnstile = f.turnstile.checked;
                        // The dashboard hands over the site's keys when the check is switched on; the /admin/ page never has them and only flips the switch.
                        if (patch.turnstile && boot.turnstile && !boot.turnstile.siteKey) { f.turnstile.checked = false; return flash(t.tsNoKeys, true); }
                        if (patch.turnstile && boot.turnstile) { patch.turnstileSiteKey = boot.turnstile.siteKey; if (boot.turnstile.secret) patch.turnstileSecret = boot.turnstile.secret; }
                    }
                    if (owner) { patch.admins = csv(f.admins.value); if (f.firebaseApiKey) patch.firebaseApiKey = f.firebaseApiKey.value.trim(); }
                    try { await call({ action: 'saveSettings', settings: patch }); if (boot.onSaveTurnstile && !localKeys) boot.onSaveTurnstile(!!patch.turnstile); flash(t.saved); } catch (e) { flash(errText(e), true); }
                } }, t.save),
                h('h3', null, t.s_data),
                h('div', { class: 'sjlc-row' },
                    info.sheetUrl ? h('a', { class: 'sjlc-btn', href: info.sheetUrl, target: '_blank', rel: 'noopener noreferrer' }, t.sheet) : null,
                    h('button', { type: 'button', class: 'sjlc-btn', onclick: async () => { try { const r = await call({ action: 'purge' }); flash(`${r.removed} ${t.cleaned}`); gv = ''; refresh(true); } catch (e) { flash(errText(e), true); } } }, t.cleanNow)),
                embedBox)));
        setView('pane');
    }

    showSignIn();
    return function dispose() { disposed = true; clearTimeout(timer); root.replaceChildren(); document.title = boot.title || document.title; };
}
