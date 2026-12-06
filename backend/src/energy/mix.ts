import { DateTime } from "luxon";
import type { Fuel, Slot } from "./carbonClient.js"
import { ukDate } from "./ukTime.js"

const ALL_FUELS: Fuel[] = [
    "biomass", 
    "coal",
    "imports",
    "gas",
    "nuclear",
    "other",
    "hydro",
    "solar",
    "wind"
];

export interface DayMixSummary {
    date: string;
    slotCount: number;
    expectedSlotCount: number;
    complete: boolean;
    mix: Record<Fuel, number> | null;
    cleanPerc: number | null;
}

export interface MixForecastResponse {
    timezone: "Europe/London"
    days: DayMixSummary[];
}

function roundToOneDecimal(value: number) {
    return Math.round(value * 10) / 10;
}

export function aggregateByDay(
    slots: Slot[],
    dayStarts: DateTime[],
) : MixForecastResponse {
    const days: DayMixSummary[] = dayStarts.map((rawStart) => {
        const dayStart = rawStart.setZone("Europe/London");
        const dayEnd = dayStart.plus({ days: 1});
        const date = dayStart.toISODate();

        if (!date) {
            throw new Error(`Invalid dayStart DateTime: ${rawStart.toString()}`);
        }

        const expectedSlotCount = Math.round(
            dayEnd.diff(dayStart, "minutes").minutes / 30
        );
        
        const daySlots = slots.filter((slot) => ukDate(slot) === date);
        const slotCount = daySlots.length;

        if (slotCount === 0) {
            return {
                date,
                slotCount: 0,
                expectedSlotCount,
                complete: false,
                mix: null,
                cleanPerc: null,
            };
        }

        const mix = {} as Record<Fuel, number>;
        for (const fuel of ALL_FUELS) {
            const sum = daySlots.reduce((acc, slot) => acc + slot.mix[fuel], 0);
            mix[fuel] = roundToOneDecimal(sum / slotCount);
        }

        const cleanSum = daySlots.reduce((acc, slot) => acc + slot.cleanPerc, 0);
        const cleanPerc = roundToOneDecimal(cleanSum / slotCount);

        return {
            date,
            slotCount,
            expectedSlotCount,
            complete: slotCount === expectedSlotCount,
            mix,
            cleanPerc,
        };
    });

    return {
        timezone: "Europe/London",
        days,
    };
}