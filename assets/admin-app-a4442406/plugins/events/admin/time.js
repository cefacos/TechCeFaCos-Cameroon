/**
 * time.js — wall-clock times in a chosen time zone. An event happens at a place: "18:00 in Cairo" is the same moment for everyone, whatever zone the
 * organiser's computer is in. The script stores milliseconds since 1970 (UTC) plus the zone's name; these turn one into the other for the editor's date fields.
 */

/** The zone's offset from UTC (ms) at that moment. */
export function tzOffsetMs(utcMs, tz) {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const p = Object.fromEntries(f.formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(utcMs / 1000) * 1000;
}

export const validZone = (tz) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch (_) { return false; } };

/** "2026-11-05T18:00" typed in the zone → UTC ms (0 for an empty or invalid value). */
export function zonedToUtc(local, tz) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(local || ''));
    if (!m || !validZone(tz)) return 0;
    const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    let guess = asUtc - tzOffsetMs(asUtc, tz);
    guess = asUtc - tzOffsetMs(guess, tz);                       // once more: the offset may differ on the far side of a daylight-saving change
    return guess;
}

/** UTC ms → "2026-11-05T18:00" as the zone's clock shows it ('' for 0). */
export function utcToZoned(ms, tz) {
    if (!ms || !validZone(tz)) return '';
    return new Date(Number(ms) + tzOffsetMs(Number(ms), tz)).toISOString().slice(0, 16);
}

export const browserZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (_) { return 'UTC'; } };
