/**
 * app.js — the Enrolment manager: sign-in → Applications (approve, reject, revoke, add a student, open receipts), Courses, Gradebook, Reports, Settings (owner).
 * Mounted into the admin window inside the builder and into the Enrolment card of the stand-alone /admin/ page. Sign-in, requests and DOM
 * helpers are the Events plugin's (they know nothing about events). Everything an applicant typed is shown with textContent only.
 */
import { h, toast, dialog, csvCell, download, fmtDate } from '../../../events/admin/dom.js';
import { createApi } from '../../../events/admin/api.js';
import { signIn, emailFromToken } from '../../../events/admin/auth.js';
import { askConfirm } from '../../../events/admin/dialog.js';
import { gradebookView, reportsView, certificateSettings } from './results.js';
import { accessList } from '../../../shared/access-list.js';

const STATUS = { pending: ['Waiting', 'warning'], active: ['Enrolled', 'success'], rejected: ['Rejected', 'secondary'], revoked: ['Revoked', 'danger'] };
const SAFE_TYPES = ['application/pdf', 'image/png', 'image/jpeg'];

export function mountAdmin(root, boot) {
    let token = '';
    let disposed = false;
    const api = createApi(boot.webAppUrl, () => (boot.auth && boot.auth.getToken ? boot.auth.getToken() : token), 'enrolment');

    function loginScreen(msg) {
        const holder = h('div', { class: 'd-flex justify-content-center my-3' });
        root.replaceChildren(h('div', { class: 'card card-body shadow-sm mx-auto text-center', style: { maxWidth: '420px' } },
            h('h5', { text: 'Enrolment' }),
            h('p', { class: 'text-muted small', text: 'Sign in with the Google account that owns the enrolment script (or one you added as an admin).' }),
            msg ? h('div', { class: 'alert alert-warning small', text: msg }) : null, holder));
        (boot.auth ? boot.auth.signIn(holder) : signIn(holder, boot)).then((t) => { if (disposed) return; token = t; start(); })
            .catch((e) => { holder.replaceChildren(h('div', { class: 'text-danger small', text: e.message })); });
    }
    const signedOut = () => { token = ''; loginScreen('Your sign-in expired, or that account is not allowed here. Sign in again.'); };

    async function start() {
        root.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
        try {
            const info = await api({ action: 'info' });
            if (disposed) return;
            if (boot.siteUrl && info.owner && info.settings.siteUrl !== boot.siteUrl) {          // e-mail links open pages on the site
                api({ action: 'saveSettings', settings: { siteUrl: boot.siteUrl } }).then((r) => { Object.assign(info.settings, r.settings); }).catch(() => { /* shown in Settings */ });
            }
            shell(info);
        } catch (e) {
            if (e.name === 'AuthError') { signedOut(); return; }
            root.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }), h('button', { class: 'btn btn-outline-secondary', text: 'Try again', onclick: start }));
        }
    }

    function shell(info) {
        const tabs = [
            { id: 'applications', label: 'Applications', icon: 'person-check', view: applicationsView },
            { id: 'courses', label: 'Courses', icon: 'mortarboard', view: coursesView },
            { id: 'gradebook', label: 'Gradebook', icon: 'table', view: (content, c) => gradebookView(content, c, here(tools)) },
            { id: 'reports', label: 'Reports', icon: 'bar-chart', view: (content, c) => reportsView(content, c, here(tools)) },
            ...(info.owner ? [{ id: 'settings', label: 'Settings', icon: 'gear', view: settingsView }] : []),
        ];
        const content = h('div', { class: 'sje-pane' });
        let tabSeq = 0;
        /** Tools for one opening of a tab: they report "disposed" as soon as another tab has been opened, so a late answer draws nothing. */
        const here = (t) => { const mine = tabSeq; return { ...t, disposed: () => t.disposed() || mine !== tabSeq }; };
        const nav = h('nav', { class: 'sjc-folders', 'aria-label': 'Enrolment' });
        const ctx = { info, course: '', status: info.courses.some((c) => c.pending) ? 'pending' : '' };
        const show = async (tab) => {
            tabSeq++;
            [...nav.querySelectorAll('.sjc-folder')].forEach((b) => b.classList.toggle('active', b.dataset.tab === tab.id));
            content.replaceChildren(h('p', { class: 'text-muted', text: 'Loading…' }));
            try { await tab.view(content, ctx); } catch (e) {
                if (e.name === 'AuthError') { signedOut(); return; }
                content.replaceChildren(h('div', { class: 'alert alert-danger', text: e.message }));
            }
        };
        const tools = { api, act, disposed: () => disposed };
        ctx.go = (id) => show(tabs.find((t) => t.id === id) || tabs[0]);
        nav.append(h('div', { class: 'sjc-folders-head', text: 'Enrolment' }),
            ...tabs.map((t) => h('button', { type: 'button', class: 'sjc-folder', 'data-tab': t.id, onclick: () => show(t) }, h('i', { class: `bi bi-${t.icon}` }), h('span', { class: 'sjc-folder-name', text: t.label }))),
            h('div', { class: 'sjc-folders-spacer' }),
            h('div', { class: 'sjc-folders-foot small text-muted', text: info.email || emailFromToken(token) }));
        root.replaceChildren(h('div', { class: 'sje-shell' }, nav, content));
        show(tabs[0]);
    }

    /** May the signed-in person do this in this course? Only hides buttons: the script decides. */
    const may = (ctx, id, roles) => { const role = ctx.info.courses.find((c) => c.id === id)?.role || 'admin'; return role === 'admin' || roles.includes(role); };
    const teachable = (ctx) => ctx.info.courses.filter((c) => may(ctx, c.id, ['manager', 'teacher']));

    const courseName = (ctx, id) => ctx.info.courses.find((c) => c.id === id)?.name || id;

    /** Runs a change; shows what went wrong; returns the answer or null. */
    async function act(body, done) {
        try {
            const r = await api(body);
            if (done) toast(done, 'success');
            return r;
        } catch (e) {
            if (e.name === 'AuthError') { signedOut(); return null; }
            toast(e.message, 'danger');
            return null;
        }
    }

    async function openFile(row, file) {
        const r = await act({ action: 'getFile', id: row.id, field: file.field });
        if (!r) return;
        // only the types the script accepts: anything else is saved, never rendered
        const type = SAFE_TYPES.includes(r.type) ? r.type : 'application/octet-stream';
        const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0))], { type }));
        const save = h('a', { href: url, download: r.name, class: 'btn btn-sm btn-outline-primary mb-2', text: 'Save a copy' });
        const view = type.startsWith('image/') ? h('img', { src: url, alt: r.name, style: { maxWidth: '100%' } })
            : type === 'application/pdf' ? h('iframe', { src: url, title: r.name, style: { width: '100%', height: '60vh', border: '0' } }) : null;
        dialog(r.name, h('div', null, save, view), [{ label: 'Close' }], { wide: true });
    }

    async function applicationsView(content, ctx) {
        const r = await api({ action: 'listEnrolments', course: ctx.course || undefined, status: ctx.status || undefined });
        if (disposed) return;
        const reload = () => ctx.go('applications');
        const pick = (label, key, options) => {
            const sel = h('select', { class: 'form-select form-select-sm w-auto', 'aria-label': label, onchange: (e) => { ctx[key] = e.target.value; reload(); } },
                options.map(([v, text]) => h('option', { value: v, text })));
            sel.value = ctx[key];
            return sel;
        };
        const decide = async (row, decision, done) => {
            if (decision !== 'approve' && !(await askConfirm(`${decision === 'revoke' ? 'Take away access from' : 'Reject the application of'} ${row.email}?`, { confirmText: decision === 'revoke' ? 'Revoke' : 'Reject' }))) return;
            if (await act({ action: 'decide', id: row.id, decision }, done)) reload();
        };
        const button = (label, kind, onclick) => h('button', { type: 'button', class: `btn btn-sm btn-${kind}`, text: label, onclick });
        const rows = r.enrolments.map((row) => {
            const [label, kind] = STATUS[row.status] || [row.status, 'secondary'];
            return h('tr', null,
                h('td', null, h('div', { class: 'fw-semibold', text: row.name || '—' }), h('div', { class: 'small text-muted', text: row.email })),
                h('td', { class: 'small', text: courseName(ctx, row.course) }),
                h('td', { class: 'small' },
                    row.answers.map((a) => h('div', null, h('span', { class: 'text-muted', text: a.label + ': ' }), String(a.value))),
                    row.files.map((f) => h('button', { type: 'button', class: 'btn btn-link btn-sm p-0 d-block', onclick: () => openFile(row, f) }, h('i', { class: 'bi bi-paperclip' }), ' ' + f.label))),
                h('td', null, h('span', { class: `badge text-bg-${kind}`, text: label }), h('div', { class: 'small text-muted', text: fmtDate(new Date(row.updated).toISOString()) })),
                h('td', null, !may(ctx, row.course, ['manager', 'teacher']) ? null : h('div', { class: 'd-flex flex-wrap gap-1 justify-content-end' },
                    row.status !== 'active' ? button('Approve', 'success', () => decide(row, 'approve', 'Access granted')) : null,
                    row.status === 'pending' ? button('Reject', 'outline-secondary', () => decide(row, 'reject', 'Application rejected')) : null,
                    row.status === 'active' ? button('Revoke', 'outline-danger', () => decide(row, 'revoke', 'Access removed')) : null,
                    !may(ctx, row.course, ['manager']) ? null : h('button', { type: 'button', class: 'btn btn-sm btn-outline-danger', title: 'Delete', 'aria-label': 'Delete ' + row.email, onclick: async () => {
                        if (!(await askConfirm(`Delete the record of ${row.email}, with any uploaded files, quiz results, progress and certificate? This cannot be undone.`, { confirmText: 'Delete' }))) return;
                        if (await act({ action: 'deleteEnrolment', id: row.id }, 'Deleted')) reload();
                    } }, h('i', { class: 'bi bi-trash' })))));
        });
        const exportCsv = () => {
            const lines = [['Name', 'Email', 'Course', 'Status', 'Applied', 'Decided by', 'Answers']]
                .concat(r.enrolments.map((e) => [e.name, e.email, courseName(ctx, e.course), STATUS[e.status]?.[0] || e.status, new Date(e.created).toISOString(), e.decidedBy, e.answers.map((a) => `${a.label}: ${a.value}`).join('; ')]));
            download('enrolments.csv', '﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n'), 'text/csv');
            if (Number(r.total) > r.enrolments.length) toast(`The file has the newest ${r.enrolments.length} of ${r.total} matches: it is incomplete. Choose one course or status to export the rest.`, 'warning');
        };
        content.replaceChildren(
            h('div', { class: 'd-flex flex-wrap gap-2 align-items-center mb-3' },
                pick('Course', 'course', [['', 'All courses'], ...ctx.info.courses.map((c) => [c.id, c.name])]),
                pick('Status', 'status', [['', 'Any status'], ...Object.entries(STATUS).map(([k, v]) => [k, v[0]])]),
                h('span', { class: 'small text-muted me-auto', text: r.total > r.enrolments.length ? `Showing the newest ${r.enrolments.length} of ${r.total}` : `${r.total} in total` }),
                button('Export CSV', 'outline-secondary', exportCsv),
                teachable(ctx).length ? button('Add student', 'primary', () => addStudent(ctx)) : null),
            r.enrolments.length
                ? h('div', { class: 'table-responsive card' }, h('table', { class: 'table align-middle mb-0' },
                    h('thead', null, h('tr', null, ['Student', 'Course', 'Application', 'Status', ''].map((t) => h('th', { text: t })))), h('tbody', null, rows)))
                : h('div', { class: 'card card-body text-muted', text: ctx.info.courses.length ? 'Nothing here with these filters.' : 'No course is published to this script yet. Publish your courses from the builder first.' }));
    }

    function addStudent(ctx) {
        const course = h('select', { id: 'sje-add-course', class: 'form-select mb-2' }, teachable(ctx).map((c) => h('option', { value: c.id, text: c.name })));
        if (teachable(ctx).some((c) => c.id === ctx.course)) course.value = ctx.course;
        const email = h('input', { id: 'sje-add-email', class: 'form-control mb-2', type: 'email' });
        const name = h('input', { id: 'sje-add-name', class: 'form-control mb-2', type: 'text' });
        const field = (id, label, el) => [h('label', { class: 'form-label small', for: id, text: label }), el];
        dialog('Add a student', h('div', null,
            field('sje-add-course', 'Course', course), field('sje-add-email', 'E-mail address', email), field('sje-add-name', 'Name (optional)', name),
            h('p', { class: 'small text-muted mb-0', text: 'Access is granted at once. They sign in on the course page with this address (creating a password the first time).' })),
        [{ label: 'Cancel' }, { label: 'Add', kind: 'primary', onClick: async () => {
            const done = await act({ action: 'addStudent', course: course.value, email: email.value.trim(), name: name.value.trim() }, 'Student added');
            if (!done) return false;
            ctx.go('applications');
            return true;
        } }]);
    }

    async function coursesView(content, ctx) {
        ctx.info = await api({ action: 'info' });
        const open = (c, status) => { ctx.course = c.id; ctx.status = status; ctx.go('applications'); };
        const count = (c, status, n) => h('button', { type: 'button', class: 'btn btn-link btn-sm p-0', text: String(n), 'aria-label': `${STATUS[status][0]} in ${c.name}: ${n}`, onclick: () => open(c, status) });
        content.replaceChildren(ctx.info.courses.length
            ? h('div', { class: 'table-responsive card' }, h('table', { class: 'table align-middle mb-0' },
                h('thead', null, h('tr', null, ['Course', 'Enrolment', 'Lessons', 'Graded quizzes', 'Waiting', 'Enrolled', ''].map((t) => h('th', { text: t })))),
                h('tbody', null, ctx.info.courses.map((c) => h('tr', null,
                    h('td', { class: 'fw-semibold', text: c.name }),
                    h('td', { class: 'small', text: c.mode === 'approval' ? 'Application, you approve' : 'Automatic after e-mail activation' }),
                    h('td', { text: String(c.lessons) }),
                    h('td', { text: String(c.quizzes) }),
                    h('td', null, count(c, 'pending', c.pending)),
                    h('td', null, count(c, 'active', c.active)),
                    h('td', { class: 'text-end' }, ctx.info.owner || c.role === 'manager' ? h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', text: 'Grading and certificate', 'aria-label': 'Grading and certificate of ' + c.name,
                        onclick: () => certificateSettings(c, { act, done: () => ctx.go('courses') }) }) : null))))))
            : h('div', { class: 'card card-body text-muted', text: 'No course is published to this script yet. Publish your courses from the builder first.' }));
    }

    async function settingsView(content, ctx) {
        const s = ctx.info.settings;
        const f = { siteName: s.siteName || '', notify: s.notify !== false, notifyEmails: (s.notifyEmails || []).join(', '), mailStudent: s.mailStudent !== false,
                    maxPer10min: s.maxPer10min, maxPerEmailPerHour: s.maxPerEmailPerHour, admins: (s.admins || []).join(', ') };
        const txt = (key, label, type = 'text', hint) => h('div', { class: 'mb-3' }, h('label', { class: 'form-label small', for: 'sje-s-' + key, text: label }),
            h('input', { id: 'sje-s-' + key, class: 'form-control', type, value: f[key], oninput: (e) => { f[key] = e.target.value; } }), hint ? h('div', { class: 'form-text', text: hint }) : null);
        const chk = (key, label) => h('div', { class: 'form-check form-switch mb-3' }, h('input', { class: 'form-check-input', type: 'checkbox', id: 'sje-s-' + key, checked: f[key], onchange: (e) => { f[key] = e.target.checked; } }), h('label', { class: 'form-check-label', for: 'sje-s-' + key, text: label }));
        const save = async () => {
            const r = await act({ action: 'saveSettings', settings: { siteName: f.siteName, notify: f.notify, notifyEmails: f.notifyEmails.split(/[\s,;]+/).filter(Boolean), mailStudent: f.mailStudent,
                maxPer10min: Number(f.maxPer10min), maxPerEmailPerHour: Number(f.maxPerEmailPerHour), admins: f.admins.split(/[\s,;]+/).filter(Boolean) } }, 'Settings saved');
            if (r) Object.assign(ctx.info.settings, r.settings);
        };
        content.replaceChildren(h('div', { class: 'card card-body', style: { maxWidth: '640px' } },
            h('h5', { text: 'E-mails' }), txt('siteName', 'Site name (used in e-mail subjects)'),
            chk('mailStudent', 'E-mail the student when approved, rejected or revoked'), chk('notify', 'E-mail me when an application waits for a decision'),
            txt('notifyEmails', 'Send to', 'text', `Up to 5 addresses. Empty = ${ctx.info.email}.`),
            h('hr'), h('h5', { text: 'Limits' }),
            h('div', { class: 'row' }, h('div', { class: 'col' }, txt('maxPer10min', 'Applications per 10 minutes (all courses)', 'number')), h('div', { class: 'col' }, txt('maxPerEmailPerHour', 'Per address per hour', 'number'))),
            h('hr'), h('h5', { text: 'Access' }), accessList(f, 'admins', { label: 'Other Google accounts allowed to manage enrolment', hint: 'Only you (the owner) can change this list.' }),
            h('div', { class: 'd-flex gap-2 align-items-center' }, h('button', { type: 'button', class: 'btn btn-primary', text: 'Save settings', onclick: save }),
                ctx.info.sheetUrl ? h('a', { href: ctx.info.sheetUrl, target: '_blank', rel: 'noopener', text: 'Open your Google Sheet' }) : null)));
    }

    loginScreen();
    return () => { disposed = true; };
}
