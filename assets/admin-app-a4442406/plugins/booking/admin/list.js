/**
 * Every booking that matches, not only the first 500: the script filters first (by date range, customer or specialist) and the pages are asked for one after the other.
 * Resolves { rows, total, cut } — cut is true only if something is still missing after `max` rows.
 */
export async function listAll(api, params, max = 10000) {
    const rows = []; let total = 0;
    for (let offset = 0; offset < max; offset += 500) {
        const r = await api({ action: 'listBookings', ...params, limit: 500, offset });
        rows.push(...r.bookings); total = r.total;
        if (rows.length >= total || !r.bookings.length) break;
    }
    return { rows, total, cut: rows.length < total };
}
