/**
 * table.js — the look and behaviour of every plugin admin table (see TABLES.md): outer border, shaded header, alternate rows, and a click on a column
 * header sorts by it (click again to reverse). Give it a normal <table> with one header row; put the result in the page.
 */

function loadCss() {
    if (document.getElementById('sjt-css')) return;
    const link = document.createElement('link');
    link.id = 'sjt-css'; link.rel = 'stylesheet'; link.href = new URL('./table.css', import.meta.url).href;
    document.head.append(link);
}

/** What a cell sorts by: its data-sort attribute when the shown text would not sort right (dates, money), else the text. */
const valueOf = (row, i) => { const td = row.children[i];return td ? (td.getAttribute('data-sort') ?? td.textContent).trim() : ''; };

/** Numbers by size, everything else as the reader's language orders it. Empty cells and dashes stay at the bottom in both directions. */
function compare(a, b, dir) {
    const empty = (v) => v === '' || v === '—';
    if (empty(a) || empty(b)) return empty(a) - empty(b);
    const n = Number(a), m = Number(b);
    return dir * (Number.isNaN(n) || Number.isNaN(m) ? a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }) : n - m);
}

/**
 * `sort` is a plain object the caller keeps ({ col, dir }), so the chosen order survives a repaint (a search, a reload).
 * @returns the bordered, sideways-scrolling box holding the table
 */
export function dataTable(table, { sort = {} } = {}) {
    loadCss();
    table.classList.add('table', 'sjt', 'align-middle');
    const heads = [...table.querySelector('thead tr').children];
    const body = table.querySelector('tbody');
    const original = [...body.children];
    const apply = () => {
        const rows = sort.col == null ? original : [...original].sort((x, y) => compare(valueOf(x, sort.col), valueOf(y, sort.col), sort.dir));
        body.append(...rows);
        heads.forEach((th, i) => {
            const on = sort.col === i;
            th.setAttribute('aria-sort', on ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none');
            th.querySelector('.sjt-arrow').className = 'sjt-arrow bi bi-' + (on ? (sort.dir > 0 ? 'arrow-up' : 'arrow-down') : 'arrow-down-up');
        });
    };
    heads.forEach((th, i) => {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'sjt-sort';
        const arrow = document.createElement('i');
        arrow.className = 'sjt-arrow'; arrow.setAttribute('aria-hidden', 'true');
        button.append(...th.childNodes, arrow);
        button.addEventListener('click', () => { sort.dir = sort.col === i ? -sort.dir : 1; sort.col = i; apply(); });
        th.append(button);
    });
    apply();
    const box = document.createElement('div');
    box.className = 'sjt-box';
    box.append(table);
    return box;
}
