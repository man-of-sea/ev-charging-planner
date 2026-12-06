import { DateTime } from "luxon";
import type { Slot } from "./carbonClient.js"

export interface BestWindowResult {
    start: DateTime;
    end: DateTime;
    cleanPerc: number;
}

export function findBestWindow(
    slots: Slot[],
    slotsNeeded: number
): BestWindowResult | null {
    if (slotsNeeded <= 0 || slots.length < slotsNeeded) {
        return null;
    }

    let startIndex = 0;
    let sum = 0;    

    let bestSum = -Infinity;
    let bestStart: DateTime | null = null;
    let bestEnd: DateTime | null = null;
    
    for (let i = 0; i < slots.length; i++) {
        const current = slots[i];
        if (!current) {
            continue;
        }

        if (i === 0) {
            startIndex = 0;
            sum = current.cleanPerc;
        } else {
            const prev = slots[i - 1];
            if (!prev || !current.from.equals(prev.to)) {
                startIndex = i;
                sum = current.cleanPerc;
            } else {
                sum += current.cleanPerc;

                if (i - startIndex + 1 > slotsNeeded) {
                    const oldest = slots[startIndex];
                    if (!oldest) {
                        throw new Error(`Unexpected missing slot at index ${startIndex}`);
                    }
                    sum -= oldest.cleanPerc;
                    startIndex++;
                }
            }
        }

        if (i - startIndex + 1 === slotsNeeded) {
            if (sum > bestSum) {
                const windowStartSlot = slots[startIndex];
                if (!windowStartSlot) {
                    throw new Error(`Unexpected missing slot at index ${startIndex}`);
                }
                bestSum = sum;
                bestStart = windowStartSlot.from;
                bestEnd = current.to;
            }
        }
    }

    if (!bestStart || !bestEnd) {
        return null;
    }

    return {
        start: bestStart,
        end: bestEnd,
        cleanPerc: bestSum / slotsNeeded,
    };
}