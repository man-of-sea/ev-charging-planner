import { DateTime } from "luxon"

const UK_ZONE = 'Europe/London';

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