import { DateTime } from 'luxon';
import { z } from 'zod';
import { AppError } from '../errors.js';

export type Fuel =
    | "biomass"
    | "coal"
    | "imports"
    | "gas"
    | "nuclear"
    | "other"
    | "hydro"
    | "solar"
    | "wind";

export interface Slot {
    from: DateTime;
    to: DateTime;
    mix: Record<Fuel, number>;
    cleanPerc: number;
}

const KNOWN_FUELS: Set<Fuel> = new Set([
    "biomass",
    "coal",
    "imports",
    "gas",
    "nuclear",
    "other",
    "hydro",
    "solar",
    "wind"
]);

const CLEAN_FUELS: Set<Fuel> = new Set([
    "biomass",
    "nuclear",
    "hydro",
    "solar",
    "wind"
]);

const carbonResponseSchema = z.object({
    data: z.array(
        z.object({
            from: z.string(),
            to: z.string(),
            generationmix: z.array(
                z.object({
                    fuel: z.string(),
                    perc: z.number(),
                })
            ),
        })
    ),
});

interface CacheEntry {
    slots: Slot[];
    fetchedAt: DateTime;
}

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const cache = new Map<string, CacheEntry>();

function buildCarbonUrl(from: DateTime, to: DateTime): string {
    const fromIso = from.toUTC().toFormat("yyyy-MM-dd'T'HH:mm'Z'");
    const toIso = to.toUTC().toFormat("yyyy-MM-dd'T'HH:mm'Z'");

    return `https://api.carbonintensity.org.uk/generation/${fromIso}/${toIso}`;
}

function emptyMix(): Record<Fuel, number> {
    return {
        biomass: 0,
        coal: 0,
        imports: 0,
        gas: 0,
        nuclear: 0,
        other: 0,
        hydro: 0,
        solar: 0,
        wind: 0,
    };
}

function isFuel(s: string): s is Fuel { return KNOWN_FUELS.has(s as Fuel); }

function normalizeSlot(raw: z.infer<typeof carbonResponseSchema>["data"][number]): Slot {
    const from = DateTime.fromISO(raw.from, { zone: "utc" });
    const to = DateTime.fromISO(raw.to, { zone: "utc" });
    const mix = emptyMix();
    let cleanPerc = 0;

    for (const item of raw.generationmix) {
        if (isFuel(item.fuel)) {
            const fuel = item.fuel;
            mix[fuel] = item.perc;
            if (CLEAN_FUELS.has(fuel)) {
                cleanPerc += item.perc;
            }
        } else {
            console.warn(`Unknown fuel encountered in generationmix: ${item.fuel}`);
        }
    }

    return {
        from,
        to,
        mix,
        cleanPerc
    };
}

export async function getSlots(from: DateTime, to: DateTime): Promise<Slot[]> {
    const fromUtc = from.toUTC();
    const toUtc = to.toUTC();
    const url = buildCarbonUrl(fromUtc, toUtc);

    const cached = cache.get(url);
    if (cached && DateTime.now().diff(cached.fetchedAt).as("milliseconds") < CACHE_TTL_MS) {
        return cached.slots;
    }

    try {
        const res = await fetch(url, {
            signal: AbortSignal.timeout(8000)
        });

        if (!res.ok) {
            throw new Error(`Upstream API returned HTTP ${res.status}`);
        }

        const json: unknown = await res.json();
        const parsed = carbonResponseSchema.safeParse(json);

        if (!parsed.success) {
            throw new Error(`Invalid upstream payload: ${z.prettifyError(parsed.error)}`);
        }

        const byTimestamp = new Map<number, Slot>();

        for (const entry of parsed.data.data) {
            const slot = normalizeSlot(entry);
            if (!slot.from.isValid || !slot.to.isValid) {
                continue;
            }
            if (slot.from >= fromUtc && slot.from < toUtc) {
                byTimestamp.set(slot.from.toMillis(), slot);
            }
        }

        const slots = Array.from(byTimestamp.values()).sort(
            (a, b) => a.from.toMillis() - b.from.toMillis()
        );

        cache.set(url, { slots, fetchedAt: DateTime.now() });
        return slots;
    } catch (err) {
        if (cached) {
            console.warn(`Carbon intensity API failed, serving stale cache for ${url}`, err);
            return cached.slots;
        }

        console.error(`Carbon intensity API failed with no cache available for ${url}`, err);
        throw new AppError(
            503,
            "UPSTREAM_UNAVAILABLE",
            "Carbon intensity forecast is currently unavailable"
        );
    }
}