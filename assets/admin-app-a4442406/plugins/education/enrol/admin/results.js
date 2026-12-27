/** results.js — Gradebook (marks, certificates), Reports (enrolment, lesson completion, hardest questions) and a course's grading settings. */
import { h, dialog, csvCell, download, fmtDate } from '../../../events/admin/dom.js';
import { askConfirm } from '../../../events/admin/dialog.js';

const pct = (v) => (v === null || v === undefined ? '—' : `${v}%`);
const csv = (name, lines) => download(name, '﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n'), 'text/csv');
const table = (heads, rows) => h('div', { class: 'table-responsive card mb-3' }, h('table', { class: 'table table-sm align-middle mb-0' },
    h('thead', null, h('tr', null, heads.map((t) => h('th', { text: t })))), h('tbody', null, rows)));
const exportButton = (label, onclick) => h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', text: label, onclick });
const empty = (text) => h('div', { class: 'card card-body text-muted', text });

/** The course picker shared by both screens. Returns null when there is no course. */
function picker(ctx, tab) {
    const courses = ctx.info.courses;
    if (!courses.length) return null;
    if (!courses.some((c) => c.id === ctx.resultsCourse)) ctx.resultsCourse = courses[0].id;
    const sel = h('select', { class: 'form-select form-select-sm w-auto', 'aria-label': 'Course', onchange: (e) => { ctx.resultsCourse = e.target.value; ctx.go(tab); } },
        courses.map((c) => h('option', { value: c.id, text: c.name })));
    sel.value = ctx.resultsCourse;
    return sel;
}

export async function gradebookView(content, ctx, { api, act, disposed }) {
    const sel = picker(ctx, 'gradebook');
    if (!sel) { content.replaceChildren(empty('No course is published to this script yet.')); return; }
    const course = ctx.resultsCourse;
    const r = await api({ action: 'gradebook', course });
    if (disposed()) return;
    const certify = async (s, revoke) => {
        if (revoke && !(await askConfirm(`Withdraw the certificate of ${s.email}? Its check page will say it is not valid.`, { confirmText: 'Withdraw' }))) return;
        if (!revoke && !s.eligible && !(await askConfirm(`${s.email} has not met the requirements. Issue a certificate anyway?`, { confirmText: 'Issue', danger: false }))) return;
        if (await act({ action: 'certificate', course, email: s.email, revoke }, revoke ? 'Certificate withdrawn' : 'Certificate issued')) ctx.go('gradebook');
    };
    const canCertify = (ctx.info.courses.find((c) => c.id === course)?.role || 'admin') !== 'assistant';          // the script enforces it
    const certCell = (s) => {
        const c = s.certificate, valid = c && !c.revoked;
        return h('td', { class: 'text-nowrap' },
            h('span', { class: `badge me-2 text-bg-${valid ? 'success' : c ? 'danger' : s.eligible ? 'info' : 'secondary'}`, text: valid ? 'Issued ' + fmtDate(new Date(c.issued).toISOString()) : c ? 'Withdrawn' : s.eligible ? 'Due' : 'Not yet' }),
            !canCertify ? null : h('button', { type: 'button', class: `btn btn-sm btn-outline-${valid ? 'danger' : 'primary'}`, text: valid ? 'Withdraw' : 'Issue', 'aria-label': `${valid ? 'Withdraw' : 'Issue'} certificate: ${s.email}`, onclick: () => certify(s, valid) }));
    };
    const exportCsv = () => csv('gradebook.csv', [['Name', 'Email', ...r.quizzes.map((q) => q.title), 'Required lessons done', 'Required lessons', 'Grade', 'Certificate'],
        ...r.students.map((s) => [s.name, s.email, ...r.quizzes.map((q) => s.scores[q.key] ?? ''), s.done, s.required, s.grade ?? '', s.certificate && !s.certificate.revoked ? s.certificate.code : ''])]);
    content.replaceChildren(
        h('div', { class: 'd-flex flex-wrap gap-2 align-items-center mb-3' }, sel, h('span', { class: 'small text-muted me-auto', text: `Pass mark ${r.passMark}%. Quizzes weigh the same; the best attempt counts.` }), exportButton('Export CSV', exportCsv)),
        r.students.length
            ? table(['Student', ...r.quizzes.map((q) => q.title), 'Lessons', 'Grade', 'Certificate'], r.students.map((s) => h('tr', null,
                h('td', null, h('div', { class: 'fw-semibold', text: s.name || '—' }), h('div', { class: 'small text-muted', text: s.email })),
                r.quizzes.map((q) => h('td', { text: pct(s.scores[q.key]) })),
                h('td', { text: `${s.done} / ${s.required}` }),
                h('td', { class: 'fw-semibold', text: pct(s.grade) }),
                certCell(s))))
            : empty('No enrolled students in this course yet.'));
}

export async function reportsView(content, ctx, { api, disposed }) {
    const sel = picker(ctx, 'reports');
    if (!sel) { content.replaceChildren(empty('No course is published to this script yet.')); return; }
    const r = await api({ action: 'report', course: ctx.resultsCourse });
    if (disposed()) return;
    const tile = (label, value) => h('div', { class: 'col-6 col-md-4 col-xl-2' }, h('div', { class: 'card card-body py-2 h-100' }, h('div', { class: 'small text-muted', text: label }), h('div', { class: 'h4 mb-0', text: String(value) })));
    const share = (n) => (r.students ? Math.round(n / r.students * 100) : 0);
    const bar = (n) => h('td', { style: { minWidth: '140px' } }, h('div', { class: 'd-flex align-items-center gap-2' },
        h('div', { class: 'progress flex-grow-1', style: { height: '8px' } }, h('div', { class: 'progress-bar', style: { width: share(n) + '%' } })), h('span', { class: 'small', text: `${n} (${share(n)}%)` })));
    content.replaceChildren(
        h('div', { class: 'd-flex flex-wrap gap-2 align-items-center mb-3' }, sel, h('span', { class: 'me-auto' }),
            exportButton('Export lessons', () => csv('lessons.csv', [['Lesson', 'Required', 'Opened', 'Completed', 'Students'], ...r.lessons.map((l) => [l.title, l.required ? 'yes' : 'no', l.opened, l.completed, r.students])])),
            exportButton('Export questions', () => csv('questions.csv', [['Quiz', 'Question', 'Text', 'Times answered', 'Correct %'], ...r.questions.map((q) => [q.quiz, q.number, q.stem, q.answers, q.correct])]))),
        h('div', { class: 'row g-2 mb-3' }, tile('Enrolled', r.students), tile('Waiting', r.statuses.pending), tile('Rejected / revoked', r.statuses.rejected + r.statuses.revoked), tile('Certificates', r.certificates), tile('Average grade', pct(r.averageGrade)), tile('Quiz attempts', r.attempts)),
        h('h6', { text: 'Lessons' }),
        r.lessons.length ? table(['Lesson', 'Opened', 'Completed'], r.lessons.map((l) => h('tr', null, h('td', { text: (l.title || l.id) + (l.required ? '' : ' (optional)') }), bar(l.opened), bar(l.completed))))
            : empty('Publish the lessons again to list them here.'),
        h('h6', { text: 'Questions, hardest first' }),
        r.questions.length ? table(['Quiz', '#', 'Question', 'Answers', 'Correct'], r.questions.map((q) => h('tr', null, h('td', { class: 'small', text: q.quiz }), h('td', { text: String(q.number) }), h('td', { class: 'small', text: q.stem }), h('td', { text: String(q.answers) }), h('td', { class: 'fw-semibold', text: q.correct + '%' }))))
            : empty('No quiz has been answered yet.'));
}

/** Owner only: pass mark and what the certificate shows. Pictures are addresses (https) of images already online, for example on the published site. */
export function certificateSettings(course, { act, done }) {
    const s = course.settings;
    const field = (id, label, type, value, hint) => {
        const input = h('input', { id: 'sje-c-' + id, class: 'form-control', type, value: value ?? '' });
        return { input, node: h('div', { class: 'mb-2' }, h('label', { class: 'form-label small mb-1', for: 'sje-c-' + id, text: label }), input, hint ? h('div', { class: 'form-text', text: hint }) : null) };
    };
    const passMark = field('passMark', 'Pass mark (% average of the graded quizzes)', 'number', s.passMark);
    const on = h('input', { id: 'sje-c-certificate', class: 'form-check-input', type: 'checkbox', checked: !!s.certificate });
    const issuer = field('issuer', 'Issued by', 'text', s.issuer, 'Empty = the site name from Settings.');
    const signatory = field('signatory', 'Name under the signature', 'text', s.signatory);
    const logo = field('logoUrl', 'Logo address (https://…)', 'url', s.logoUrl);
    const signature = field('signatureUrl', 'Signature picture address (https://…)', 'url', s.signatureUrl);
    dialog('Grading and certificate: ' + course.name, h('div', null, passMark.node,
        h('div', { class: 'form-check form-switch my-3' }, on, h('label', { class: 'form-check-label', for: 'sje-c-certificate', text: 'Give a certificate when the required lessons are done and the pass mark is reached' })),
        issuer.node, signatory.node, logo.node, signature.node),
    [{ label: 'Cancel' }, { label: 'Save', kind: 'primary', onClick: async () => {
        const bad = [logo, signature].some((f) => f.input.value.trim() && !/^https:\/\//i.test(f.input.value.trim()));
        const r = bad ? null : await act({ action: 'courseSettings', course: course.id, settings: { passMark: passMark.input.value, certificate: on.checked, issuer: issuer.input.value, signatory: signatory.input.value, logoUrl: logo.input.value.trim(), signatureUrl: signature.input.value.trim() } }, 'Saved');
        if (bad) logo.node.append(h('div', { class: 'text-danger small', text: 'Picture addresses must start with https://' }));
        if (!r) return false;
        done();
        return true;
    } }]);
}
