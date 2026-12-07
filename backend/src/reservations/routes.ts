import { z } from "zod"
import { Router } from "express"
import type { Request, Response, NextFunction } from "express"
import { AppError } from "../errors.js";
import * as service from "./service.js";

const uuidSchema = z.uuid();
const chargerIdSchema = z.coerce.number().int().positive();

const calendarQuerySchema = z.object({
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
});

const createReservationSchema = z.object({
    chargerId: z.number().int().positive(),
    start: z.iso.datetime({ offset: true }),
    hours: z.number().int().min(1).max(6),
});

function requireUserId(req: Request): string {
    const raw = req.header("X-User-Id");
    const parsed = uuidSchema.safeParse(raw);
    if (!parsed.success) {
        throw new AppError(
            400,
            "MISSING_USER_ID",
            "Missing or invalid X-User-Id header"
        );
    }
    return parsed.data;
}

function optionalUserId(req: Request): string | null {
    const raw = req.header("X-User-Id");
    if (!raw) { return null; }
    const parsed = uuidSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
}

const router = Router();

router.get("/chargers", async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const chargers = await service.listChargers();
        res.status(200).json(chargers);
    } catch (err) {
        next(err);
    }
});

router.get("/chargers/:id/bookings", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const idParsed = chargerIdSchema.safeParse(req.params.id);
        const queryParsed = calendarQuerySchema.safeParse(req.query);

        if (!idParsed.success || !queryParsed.success) {
            throw new AppError(
                400,
                "VALIDATION_ERROR",
                "Invalid charger id or query parameters"
            );
        }

        const userId = optionalUserId(req);
        const bookings = await service.getChargerBookings(
            idParsed.data,
            userId,
            queryParsed.data.from,
            queryParsed.data.to
        );

        res.status(200).json(bookings);
    } catch (err) {
        next(err);
    }
});

router.post("/reservations", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = requireUserId(req);

        const bodyParsed = createReservationSchema.safeParse(req.body);      
        if (!bodyParsed.success) {
            throw new AppError(
                400,
                "VALIDATION_ERROR",
                "Invalid request body",
                bodyParsed.error.issues
            );
        }

        const created = await service.createReservation(
            userId,
            bodyParsed.data.chargerId,
            bodyParsed.data.start,
            bodyParsed.data.hours
        );

        res.status(201).json(created)
    } catch (error) {
        next(error);
    }
});

router.get("/reservations", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = requireUserId(req);
        const reservations = await service.listUserReservations(userId);
        res.status(200).json(reservations);
    } catch (err) {
        next (err);
    }
});

router.delete("/reservations/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = requireUserId(req);

        const idParsed = uuidSchema.safeParse(req.params.id);
        if (!idParsed.success) {
            throw new AppError(
                400,
                "VALIDATION_ERROR",
                "Invalid reservation id"
            );
        }

        await service.cancelReservation(idParsed.data, userId);
        res.status(204).send();
    } catch (err) {
        next(err);
    }
})

export default router;