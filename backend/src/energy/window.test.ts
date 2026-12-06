import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import type { Fuel, Slot } from "./carbonClient.js";
import { findBestWindow } from "./window.js";

function makeSlot(fromIsoUtc: string, cleanPerc: number): Slot {
  const from = DateTime.fromISO(fromIsoUtc, { zone: "utc" });
  const to = from.plus({ minutes: 30 });

  const mix: Record<Fuel, number> = {
    biomass: 0,
    coal: 0,
    imports: 0,
    gas: 100 - cleanPerc,
    nuclear: 0,
    other: 0,
    hydro: 0,
    solar: 0,
    wind: cleanPerc,
  };

  return {
    from,
    to,
    mix,
    cleanPerc,
  };
}

function makeConsecutiveSlots(
  startIsoUtc: string,
  cleanPercentages: number[]
): Slot[] {
  const start = DateTime.fromISO(startIsoUtc, { zone: "utc" });
  return cleanPercentages.map((perc, idx) => {
    const slotStart = start.plus({ minutes: idx * 30 }).toISO({
      suppressMilliseconds: true,
    });
    if (!slotStart) {
      throw new Error("Invalid start timestamp");
    }
    return makeSlot(slotStart, perc);
  });
}

describe("findBestWindow", () => {
  it("Finds the cleanest window in the middle of the data", () => {
    // 6 slots (3 hours total), looking for a 2-slot (1-hour) window
    const slots = makeConsecutiveSlots("2026-12-06T10:00:00Z", [
      20, // 10:00 - 10:30
      30, // 10:30 - 11:00
      90, // 11:00 - 11:30  <-- best window start
      95, // 11:30 - 12:00  <-- best window end (avg 92.5)
      40, // 12:00 - 12:30
      10, // 12:30 - 13:00
    ]);

    const result = findBestWindow(slots, 2);

    expect(result).not.toBeNull();
    expect(result?.start.toISO({ suppressMilliseconds: true })).toBe(
      "2026-12-06T11:00:00Z"
    );
    expect(result?.end.toISO({ suppressMilliseconds: true })).toBe(
      "2026-12-06T12:00:00Z"
    );
    expect(result?.cleanPerc).toBe(92.5);
  });

  it("Finds a best window that crosses UK midnight (both GMT and BST)", () => {
    // In BST (July), 22:30Z is 23:30 London time and 23:00Z is 00:00 London time
    const slots = makeConsecutiveSlots("2026-07-14T22:00:00Z", [
      30, // 22:00Z (23:00 BST)
      85, // 22:30Z (23:30 BST) <-- crosses UK midnight
      95, // 23:00Z (00:00 BST) <-- avg 90.0
      40, // 23:30Z (00:30 BST)
    ]);

    const result = findBestWindow(slots, 2);

    expect(result).not.toBeNull();
    expect(result?.start.toISO({ suppressMilliseconds: true })).toBe(
      "2026-07-14T22:30:00Z"
    );
    expect(result?.end.toISO({ suppressMilliseconds: true })).toBe(
      "2026-07-14T23:30:00Z"
    );
    expect(result?.cleanPerc).toBe(90);
  });

  it("Ignores windows that would span a gap in the data", () => {
    const slots: Slot[] = [
      makeSlot("2026-12-06T10:00:00Z", 50),
      makeSlot("2026-12-06T10:30:00Z", 95),
      // Missing 11:00:00Z slot creates a 30-minute gap
      makeSlot("2026-12-06T11:30:00Z", 95),
      makeSlot("2026-12-06T12:00:00Z", 60),
    ];

    // Even though 10:30 (95) + 11:30 (95) averages 95, they are not contiguous.
    // Valid 2-slot windows are 10:00-11:00 (avg 72.5) and 11:30-12:30 (avg 77.5).
    const result = findBestWindow(slots, 2);

    expect(result).not.toBeNull();
    expect(result?.start.toISO({ suppressMilliseconds: true })).toBe(
      "2026-12-06T11:30:00Z"
    );
    expect(result?.end.toISO({ suppressMilliseconds: true })).toBe(
      "2026-12-06T12:30:00Z"
    );
    expect(result?.cleanPerc).toBe(77.5);
  });

  it("returns the earlier window when two windows have identical clean percentages", () => {
    const slots = makeConsecutiveSlots("2026-12-06T08:00:00Z", [
      50, // 08:00 - 08:30
      80, // 08:30 - 09:00  <-- first 80+80 window (08:30 to 09:30)
      80, // 09:00 - 09:30
      50, // 09:30 - 10:00
      80, // 10:00 - 10:30  <-- second 80+80 window (10:00 to 11:00)
      80, // 10:30 - 11:00
      50, // 11:00 - 11:30
    ]);

    const result = findBestWindow(slots, 2);

    expect(result).not.toBeNull();
    expect(result?.start.toISO({ suppressMilliseconds: true })).toBe(
      "2026-12-06T08:30:00Z"
    );
    expect(result?.end.toISO({ suppressMilliseconds: true })).toBe(
      "2026-12-06T09:30:00Z"
    );
    expect(result?.cleanPerc).toBe(80);
  });

  it("returns null when slotsNeeded is larger than the available data", () => {
    const slots = makeConsecutiveSlots("2026-12-06T10:00:00Z", [70, 80, 90]);

    const result = findBestWindow(slots, 4);

    expect(result).toBeNull();
  });

  it("handles 1-hour (2 slots) and 6-hour (12 slots) durations accurately", () => {
    // 14 consecutive slots (7 hours total)
    const slots = makeConsecutiveSlots("2026-12-06T00:00:00Z", [
      40, // 00:00
      50, // 00:30
      60, // 01:00 <-- start of best 12-slot (6h) window
      60, // 01:30
      60, // 02:00
      60, // 02:30
      60, // 03:00
      60, // 03:30
      60, // 04:00
      60, // 04:30
      60, // 05:00
      60, // 05:30
      90, // 06:00 <-- start of best 2-slot (1h) window
      90, // 06:30 <-- end of both windows (07:00)
    ]);

    // 1 hour = 2 slots
    const oneHour = findBestWindow(slots, 2);
    expect(oneHour?.start.toISO({ suppressMilliseconds: true })).toBe(
      "2026-12-06T06:00:00Z"
    );
    expect(oneHour?.end.toISO({ suppressMilliseconds: true })).toBe(
      "2026-12-06T07:00:00Z"
    );
    expect(oneHour?.cleanPerc).toBe(90);

    // 6 hours = 12 slots (01:00Z to 07:00Z: ten 60s + two 90s = 780 / 12 = 65)
    const sixHours = findBestWindow(slots, 12);
    expect(sixHours?.start.toISO({ suppressMilliseconds: true })).toBe(
      "2026-12-06T01:00:00Z"
    );
    expect(sixHours?.end.toISO({ suppressMilliseconds: true })).toBe(
      "2026-12-06T07:00:00Z"
    );
    expect(sixHours?.cleanPerc).toBe(65);
  });
});
