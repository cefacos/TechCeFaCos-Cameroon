/**
 * photo.js — choosing a picture for a specialist or a service. Nobody types an address.
 * Inside the builder `boot.pickImage` opens the builder's picker (library, stock search, AI, upload).
 * The separate /admin/ page has no media library, so there it is a file from the computer or phone. Either way the picture is shrunk and saved as data.
 */
import { squareThumb, wideThumb } from '../../../js/photo_thumb.js';

/** done({ url, preview } | { error }); { shape: 'wide' } for a service, square otherwise. */
export function fromDevice(done, { shape } = {}) {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.hidden = true; input.className = 'sjbk-file';
    input.addEventListener('cancel', () => input.remove());
    input.addEventListener('change', async () => {
        const file = input.files && input.files[0];
        input.remove();
        if (!file) return;
        try { const data = await (shape === 'wide' ? wideThumb : squareThumb)(file); done({ url: data, preview: data }); }
        catch (_) { done({ error: 'That file could not be read as a picture. Try a JPEG or PNG.' }); }
    });
    document.body.append(input);
    input.click();
}

export const pickerFor = (boot) => (boot && boot.pickImage) || fromDevice;
