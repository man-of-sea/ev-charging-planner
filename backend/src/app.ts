import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import pool from './db/pool.js';
import { notFoundHandler, errorHandler } from './errors.js';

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

app.use(notFoundHandler);
app.use(errorHandler);