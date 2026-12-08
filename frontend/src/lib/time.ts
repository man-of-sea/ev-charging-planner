import { DateTime } from "luxon"

export const UK_ZONE = 'Europe/London';

export function formatDayLabel(date: string) : string {
    const dt = DateTime.fromISO(date);
    if (!dt.isValid) { return date; }
    return dt.toFormat('ccc d LLL');
}

export function toUkDateTime(iso: string) : DateTime {
    return DateTime.fromISO(iso, { setZone: true }).setZone(UK_ZONE);
}

export function formatUkDateTime(iso: string) : string {
    const dt = toUkDateTime(iso);
    if (!dt.isValid) { return iso; }
    return `${dt.toFormat('dd LLL yyyy, HH:mm')} ${dt.offsetNameShort}`;
}

export function formatUkTime(iso: string) : string {
    const dt = toUkDateTime(iso);
    if (!dt.isValid) { return iso; }
    return `${dt.toFormat('HH:mm')} ${dt.offsetNameShort}`;
}

export function formatUkRange(startIso: string, endIso: string) : string {
    const start = toUkDateTime(startIso);
    const end = toUkDateTime(endIso);
    if (!start.isValid || !end.isValid) {
        return `${startIso} - ${endIso}`;
    }
    return `${start.toFormat('dd LLL yyyy, HH:mm')} - ${end.toFormat('HH:mm')} ${end.offsetNameShort}`;
}

export function ukFormToUtcIso(date: string, time: string) : string | null {
    const dt = DateTime.fromISO(`${date}T${time}`, { zone: UK_ZONE }).toUTC();
    if (!dt.isValid) { return null; }
    return dt.toISO();
}

export function utcIsoToUkForm(iso: string) : { date: string; time: string; } {
    const dt = DateTime.fromISO(iso, { setZone: true }).setZone(UK_ZONE);
    if (!dt.isValid) { 
        const nowUk = DateTime.now().setZone(UK_ZONE);
        return { date: nowUk.toFormat('yyyy-MM-dd'), time: '10:00' };
    }
    return {
        date: dt.toFormat('yyyy-MM-dd'),
        time: dt.toFormat('HH:mm'),
    };
}