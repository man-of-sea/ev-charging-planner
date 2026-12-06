import { DateTime } from "luxon";

export function ukDayStart(n: number): DateTime {
    return DateTime.now()
        .setZone("Europe/London")
        .startOf("day")
        .plus({ days: n });
} 

export function forecastRange(): { from: DateTime; to: DateTime } {
    return {
        from: ukDayStart(0).toUTC(),
        to: ukDayStart(3).toUTC(),
    };
}

export function ukDate(slot: { from: DateTime }): string {
    const isoDate = slot.from.setZone("Europe/London").toISODate();
    if (!isoDate) {
        throw new Error(`Invalid DateTime on slot: ${slot.from.toString()}`);
    }
    return isoDate;
}