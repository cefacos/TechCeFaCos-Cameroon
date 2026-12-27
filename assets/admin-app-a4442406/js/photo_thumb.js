/**
 * photo_thumb.js — a small copy of a picture as a data: address, for things that keep their picture themselves (a specialist or a service in the booking admin).
 * On white, so a transparent picture does not turn black in JPEG.
 */
async function load(src) {
    if (src instanceof Blob) return createImageBitmap(src);          // a file the owner chose
    const res = await fetch(src);
    if (!res.ok) throw new Error('The picture could not be loaded.');
    return createImageBitmap(await res.blob());
}

/** Cut a w × h window out of the picture (`lift`: 2 = centred, 3 = a little higher, for faces) and return it as a JPEG data: address. */
function cut(bmp, w, h, lift, quality) {
    const scale = Math.max(w / bmp.width, h / bmp.height);
    const sw = w / scale, sh = h / scale;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w); canvas.height = Math.round(h);
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / lift, sw, sh, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
}

/** A person: square, 160 px. */
export async function squareThumb(src, size = 160) {
    const bmp = await load(src);
    const out = Math.min(size, bmp.width, bmp.height);
    const data = cut(bmp, out, out, 3, 0.82);
    bmp.close?.();
    return data;
}

/** A service: 400 × 250 for the top of its card. Quality, then size, steps down until it fits what the booking script accepts. */
export async function wideThumb(src, { width = 400, max = 34000 } = {}) {
    const bmp = await load(src);
    let w = Math.min(width, bmp.width), quality = 0.8, data = '';
    for (let i = 0; i < 12; i++) {
        data = cut(bmp, w, w * 0.625, 2, quality);
        if (data.length <= max) break;
        if (quality > 0.55) quality -= 0.1; else w *= 0.85;
    }
    bmp.close?.();
    return data;
}
