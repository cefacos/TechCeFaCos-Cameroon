/**
 * tiles.js — the figures above a plugin admin screen (see TABLES.md): up to four tinted cards, each with an icon, a number, its label and a short detail line.
 */

function loadCss() {
    if (document.getElementById('sjs-css')) return;
    const link = document.createElement('link');
    link.id = 'sjs-css'; link.rel = 'stylesheet'; link.href = new URL('./tiles.css', import.meta.url).href;
    document.head.append(link);
}

function el(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = cls;
    if (text != null) { node.textContent = String(text); node.setAttribute('dir', 'auto'); }
    return node;
}

/** One card. `tone` picks the colour: blue, violet, teal, green, amber, red or slate. `icon` is a Bootstrap icon name. */
export function statTile(icon, tone, label, value, detail) {
    const tile = el('div', 'sjs-tile sjs-t-' + tone);
    const mark = el('i', 'bi bi-' + icon);
    mark.setAttribute('aria-hidden', 'true');
    const text = el('div', 'sjs-text');
    text.append(el('div', 'sjs-value', value), el('div', 'sjs-label', label));
    if (detail) text.append(el('div', 'sjs-detail', detail));
    tile.append(mark, text);
    return tile;
}

/** Makes a card a switch: click, Enter or Space. `pressed` marks the one whose details are showing. */
export function pickable(tile, pressed, onPick) {
    tile.classList.add('sjs-pick');
    tile.setAttribute('role', 'button');
    tile.tabIndex = 0;
    tile.setAttribute('aria-pressed', String(!!pressed));
    tile.addEventListener('click', onPick);
    tile.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(); } });
    return tile;
}

/** The row of cards: one row when there is room, else two by two. */
export function statTiles(...tiles) {
    loadCss();
    const box = el('div', 'sjs-box');
    const grid = el('div', 'sjs-tiles');
    grid.append(...tiles);
    box.append(grid);
    return box;
}
