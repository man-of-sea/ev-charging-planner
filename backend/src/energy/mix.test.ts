import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import type { Fuel, Slot } from "./carbonClient.js";
import { aggregateByDay } from "./mix.js";

function makeSlot(fromIsoUtc: string, overrides: Partial<Record<Fuel, number>> = {}): Slot {
    const from = DateTime.fromISO(fromIsoUtc, { zone: "utc" });
    const to = from.plus({ minutes: 30 });

    const mix: Record<Fuel, number> = {
        biomass: 0,
        coal: 0,
        imports: 0,
        gas: 0,
        nuclear: 0,
        other: 0,
        hydro: 0,
        solar: 0,
        wind: 0,
        ...overrides,
    };

    const cleanPerc =
        mix.biomass + mix.nuclear + mix.hydro + mix.solar + mix.wind;

    return {
        from,
        to,
        mix,
        cleanPerc,
    };
}

describe("aggregateByDay", () => {
    it("Computes accurate averages and rounds to one decimal place", () => {
        const dayStart = DateTime.fromISO("2026-12-06T00:00:00", {
            zone: "Europe/London",
        });

        const slots: Slot[] = [
            makeSlot("2026-12-06T00:00:00Z", { wind: 40, gas: 40, nuclear: 20 }), // clean: 60
            makeSlot("2026-12-06T00:30:00Z", { wind: 50, gas: 30, nuclear: 20 }), // clean: 70
            makeSlot("2026-12-06T01:00:00Z", { wind: 46, gas: 34, nuclear: 20 }), // clean: 66
        ];

        const result = aggregateByDay(slots, [dayStart]);
        expect(result.timezone).toBe("Europe/London");
        expect(result.days).toHaveLength(1);

        const day = result.days[0]!;
        expect(day.date).toBe("2026-12-06");
        expect(day.slotCount).toBe(3);
        expect(day.expectedSlotCount).toBe(48);
        expect(day.complete).toBe(false);

        // (40 + 50 + 46) / 3 = 45.333... -> 45.3
        expect(day.mix?.wind).toBe(45.3);

        // (40 + 30 + 34) / 3 = 34.666... -> 34.7
        expect(day.mix?.gas).toBe(34.7);

        expect(day.mix?.nuclear).toBe(20.0);
        expect(day.mix?.solar).toBe(0);
        
        // (60 + 70 + 66) / 3 = 65.333... -> 65.3
        expect(day.cleanPerc).toBe(65.3);
    });

    it("Assigns slots across the BST (UTC+1) midnight boundary to the right UK calendar day", () => {
        const july14 = DateTime.fromISO("2026-07-14T00:00:00", {
            zone: "Europe/London",
        });
        const july15 = DateTime.fromISO("2026-07-15T00:00:00", {
            zone: "Europe/London",
        });

        const slots: Slot[] = [
            // 22:30Z = 23:30 BST -> belongs to July 14
            makeSlot("2026-07-14T22:30:00Z", { solar: 10, gas: 90 }),
            // 23:00Z = 00:00 BST -> belongs to July 15
            makeSlot("2026-07-14T23:00:00Z", { wind: 80, gas: 20 }),
        ];

        const result = aggregateByDay(slots, [july14, july15]);

        const [july14Day, july15Day] = result.days;

        expect(july14Day!.date).toBe("2026-07-14");
        expect(july14Day!.slotCount).toBe(1);
        expect(july14Day!.mix?.solar).toBe(10);
        expect(july14Day!.cleanPerc).toBe(10);

        expect(july15Day!.date).toBe("2026-07-15");
        expect(july15Day!.slotCount).toBe(1);
        expect(july15Day!.mix?.wind).toBe(80);
        expect(july15Day!.cleanPerc).toBe(80);
    });

    it("calculates expectedSlotCount as 46 on spring clock-change day and 50 on autumn clock-change day", () => {
        // 29 March 2026: clocks go forward at 01:00 UTC -> 23-hour day (46 slots)
        const springForward = DateTime.fromISO("2026-03-29T00:00:00", {
            zone: "Europe/London",
        });

        // 25 October 2026: clocks go back at 01:00 UTC -> 25-hour day (50 slots)
        const autumnBack = DateTime.fromISO("2026-10-25T00:00:00", {
            zone: "Europe/London",
        });

        const result = aggregateByDay([], [springForward, autumnBack]);
        const [july14Day, july15Day] = result.days;

        expect(july14Day!.date).toBe("2026-03-29");
        expect(july14Day!.expectedSlotCount).toBe(46);

        expect(july15Day!.date).toBe("2026-10-25");
        expect(july15Day!.expectedSlotCount).toBe(50);
    });

    it("Marks incomplete days with complete: false and empty days with null mix and cleanPerc", () => {
        const partialDay = DateTime.fromISO("2026-12-06T00:00:00", {
            zone: "Europe/London",
        });
        const emptyDay = DateTime.fromISO("2026-12-07T00:00:00", {
            zone: "Europe/London",
        });

        const slots: Slot[] = [
            makeSlot("2026-12-06T12:00:00Z", { wind: 100 }),
        ];

        const result = aggregateByDay(slots, [partialDay, emptyDay]);
        const [july14Day, july15Day] = result.days;

        expect(july14Day!.slotCount).toBe(1);
        expect(july14Day!.expectedSlotCount).toBe(48);
        expect(july14Day!.complete).toBe(false);
        expect(july14Day!.mix).not.toBeNull();

        expect(july15Day!.date).toBe("2026-12-07");
        expect(july15Day!.slotCount).toBe(0);
        expect(july15Day!.expectedSlotCount).toBe(48);
        expect(july15Day!.complete).toBe(false);
        expect(july15Day!.mix).toBeNull();
        expect(july15Day!.cleanPerc).toBeNull();
    });
});
