import { DateTime } from "luxon"
import { AppError } from "../errors.js"
import * as repo from "./repo.js"

export interface ChargerDto {
    id: number,
    code: string,
    name: string,
    location: string,
    powerKw: number
}

export interface CalendarBooking {
    start: string,
    end: string,
    mine: boolean
}

export interface UserReservationDto {
    id: string,
    chargerId: number,
    chargerName: string,
    start: string,
    end: string
}

export interface ReservationDto {
    id: string,
    chargerId: number,
    start: string,
    end: string
}

function toUtcIso(date: Date): string {
    const iso = DateTime.fromJSDate(date, { zone: "utc" }).toISO({
        suppressMilliseconds: true,
    });
    if (!iso) {
        throw new Error(`Invalid Date value from database ${date.toString()}`);
    }
    return iso;
}

function isPgErrorWithCode(err: unknown, code: string): boolean {
    return (
        typeof err === "object" 
        && err != null 
        && "code" in err 
        && err.code === code
    );
}

export function computeReservationWindow(
    startIso: string,
    hours: number,
    now: DateTime = DateTime.utc()
): { start: DateTime, end: DateTime } {
    const start = DateTime.fromISO(startIso, { setZone: true }).toUTC();
    if (!start.isValid) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid start timestamp");
    }

    if (
        (start.minute !== 0 && start.minute !== 30)
        || start.second !== 0
        || start.millisecond !== 0
    ) {
        throw new AppError(
            400,
            "VALIDATION_ERROR",
            "Start time must lie on a :00 or :30 boundary with zero seconds and milliseconds"
        );
    }

    const nowUtc = now.toUTC();
    if (start < nowUtc) {
        throw new AppError(
            400,
            "VALIDATION_ERROR",
            "Start time must not be in the past"
        );
    }

    if (start > nowUtc.plus({ days: 30 })) {
        throw new AppError(
            400,
            "VALIDATION_ERROR",
            "Start time cannot be more than 30 days ahead"
        );
    }

    return {
        start,
        end: start.plus({ hours })
    };
}

export async function listChargers(): Promise<ChargerDto[]> {
    const rows = await repo.findAllChargers();
    return rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        location: row.location,
        powerKw: row.power_kw
    }));
}

export async function getChargerBookings(
    chargerId: number,
    userId: string | null,
    fromIso: string,
    toIso: string
): Promise<CalendarBooking[]> {
    const from = DateTime.fromISO(fromIso, { setZone: true }).toUTC();
    const to   = DateTime.fromISO(toIso, { setZone: true }).toUTC();

    if (!from.isValid || !to.isValid || from >= to) {
        throw new AppError(
            400,
            "VALIDATION_ERROR",
            "'from' must be strictly earlier than 'to'"
        );
    }

    const exists = await repo.chargerExists(chargerId);
    if (!exists) {
        throw new AppError(404, "CHARGER_NOT_FOUND", "Charger not found");
    }

    const rows = await repo.findBookingsInRange(
        chargerId,
        userId,
        from.toISO({ suppressMilliseconds: true })!,
        to.toISO({ suppressMilliseconds: true })!
    );

    return rows.map((row) => ({
        start: toUtcIso(row.start_at),
        end:   toUtcIso(row.end_at),
        mine:  Boolean(row.mine)
    }));
}

export async function createReservation(
    userId: string,
    chargerId: number,
    startIso: string,
    hours: number,
    now: DateTime = DateTime.utc()
): Promise<ReservationDto> {
    const { start, end } = computeReservationWindow(startIso, hours, now);
    const startUtcIso = start.toISO({ suppressMilliseconds: true })!;
    const endUtcIso = end.toISO({ suppressMilliseconds: true })!;

    const exists = await repo.chargerExists(chargerId);
    if (!exists) {
        throw new AppError(404, "CHARGER_NOT_FOUND", "Charger not found");
    }

    const conflicts = await repo.findOverlappingActive(
        chargerId,
        startUtcIso,
        endUtcIso
    );

    if (conflicts.length > 0) {
        throw new AppError(
            409,
            "SLOT_TAKEN",
            "The requested time slot overlaps with an existing booking",
            conflicts.map((c) => ({
                start: toUtcIso(c.start_at),
                end:   toUtcIso(c.end_at)
            }))
        );
    }

    try {
        const created = await repo.insertReservation(
            chargerId,
            userId,
            startUtcIso,
            endUtcIso
        );

        return {
            id: created.id,
            chargerId: created.charger_id,
            start: toUtcIso(created.start_at),
            end: toUtcIso(created.end_at),
        };
    } catch (err) {
        if (isPgErrorWithCode(err, "23P01")) {
            const raceConflicts = await repo.findOverlappingActive(
                chargerId,
                startUtcIso,
                endUtcIso
            );
            throw new AppError(
                409,
                "SLOT_TAKEN",
                "The requested time slot overlaps with an existing booking",
                raceConflicts.map((c) => ({
                    start: toUtcIso(c.start_at),
                    end: toUtcIso(c.end_at)
                }))
            );
        }

        if (isPgErrorWithCode(err, "23503")) {
            throw new AppError(404, "CHARGER_NOT_FOUND", "Charger not found");
        }

        throw err;
    }
}

export async function listUserReservations(
    userId: string
): Promise<UserReservationDto[]> {
    const rows = await repo.findActiveByUser(userId);

    return rows.map((row) => ({
        id: row.id,
        chargerId: row.charger_id,
        chargerName: row.charger_name,
        start: toUtcIso(row.start_at),
        end: toUtcIso(row.end_at)
    }));
}

export async function cancelReservation(
    reservationId: string,
    userId: string,
    now: DateTime = DateTime.utc()
): Promise<void> {
    const existing = await repo.findReservationForCancel(reservationId, userId);

    if (!existing) {
        throw new AppError(
            404,
            "RESERVATION_NOT_FOUND",
            "Reservation not found"
        );
    }

    if (existing.status === "cancelled") {
        return;
    }

    const endAt = DateTime.fromJSDate(existing.end_at, { zone: "utc" });
    if (endAt <= now.toUTC()) {
        throw new AppError(
            409,
            "ALREADY_FINISHED",
            "Cannot cancel a reservation that has already finished"
        );
    }

    await repo.markReservationCancelled(reservationId);
}