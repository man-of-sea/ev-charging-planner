import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import pool from './db/pool.js';
import { notFoundHandler, errorHandler, AppError } from './errors.js';
import { forecastRange, ukDayStart } from './energy/ukTime.js';
import { getSlots } from './energy/carbonClient.js';
import { aggregateByDay } from './energy/mix.js';
import { z } from 'zod'
import { DateTime } from "luxon"
import { findBestWindow } from './energy/window.js';

const HALF_HOUR_MS = 1_800_000

const bestWindowQuerySchema = z.object({
    hours: z.preprocess(
        (val) => (val === "" ? undefined : val),
        z.coerce.number().int().min(1).max(6)
    )
}); 

interface ChargerRow {
    id: number;
    code: string;
    name: string;
    location: string;
    power_kw: number;
}

export const app = express();

app.use(cors({ origin: config.FRONTEND_ORIGIN.split(',') }));
app.use(express.json());

// Routes
app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
});

app.get("/api/chargers", async (_req, res) => {
    const { rows } = await pool.query<ChargerRow>(
        "SELECT id, code, name, location, power_kw FROM chargers ORDER BY code"
    );

    const chargers = rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        location: row.location,
        powerKw: row.power_kw,
    }));

    res.json(chargers);
});

app.get("/api/energy/mix", async (_req, res, next) => {
    try {
        const { from, to } = forecastRange();
        const slots = await getSlots(from, to);
        const dayStarts = [ukDayStart(0), ukDayStart(1), ukDayStart(2)];

        const payload = aggregateByDay(slots, dayStarts);
        res.json(payload);
    } catch (err) {
        next(err);
    }
});

app.get("/api/energy/best-window", async (req, res, next) => {
    try {
        const parsedQuery = bestWindowQuerySchema.safeParse(req.query);
        if (!parsedQuery.success) {
            throw new AppError(
                400,
                "VALIDATION_ERROR",
                "Invalid query parameters",
                parsedQuery.error.issues
            );
        }

        const { hours } = parsedQuery.data;
        const slotsNeeded = hours * 2;

        const now = DateTime.utc();
        const searchStart = DateTime.fromMillis(
            Math.ceil(now.toMillis() / HALF_HOUR_MS) * HALF_HOUR_MS,
            { zone: 'utc'}
        );
        const searchEnd = searchStart.plus({ hours: 48 });

        const { from, to } = forecastRange();
        const allSlots = await getSlots(from, to);

        const candidateSlots = allSlots.filter(
            (slot) => slot.from >= searchStart && slot.to <= searchEnd
        );

        const best = findBestWindow(candidateSlots, slotsNeeded);
        if (!best) {
            throw new AppError(
                422,
                "NOT_ENOUGH_DATA",
                `The forecast does not cover a ${hours}-hour window yet`
            );
        }

        const lastCandidate = candidateSlots[candidateSlots.length - 1];
        const effectiveTo = lastCandidate ? lastCandidate.to : searchEnd;

        res.json({
            hours,
            start: best.start.toISO({ suppressMilliseconds: true }),
            end: best.end.toISO({ suppressMilliseconds: true }),
            cleanPerc: Math.round(best.cleanPerc * 10) / 10,
            searched: {
                from: searchStart.toISO({ suppressMilliseconds: true} ),
                to: effectiveTo.toISO({ suppressMilliseconds: true })
            }
        });
    } catch (err) {
        next(err);
    }
});

app.use(notFoundHandler);
app.use(errorHandler);