import { describe, expect, it } from 'vitest';
import { formatUkRange, ukFormToUtcIso, utcIsoToUkForm } from './time';

describe('UK form time <-> UTC', () => {
    it('Converts a winter (GMT) form time to the same UTC hour', () => {
        expect(ukFormToUtcIso('2026-01-15', '10:00')).toBe('2026-01-15T10:00:00.000Z');
    });

    it('Converts a summer (BST) form time to one hour earlier in UTC', () => {
        expect(ukFormToUtcIso('2026-07-15', '10:00')).toBe('2026-07-15T09:00:00.000Z');
    });

    it('Converts a UTC timestamp back to UK form values', () => {
        expect(utcIsoToUkForm('2026-07-15T09:00:00Z')).toEqual({ date: '2026-07-15', time: '10:00' });
        expect(utcIsoToUkForm('2026-01-15T23:30:00Z')).toEqual({ date: '2026-01-15', time: '23:30' });
    });

    it('Moves to the next UK day when UTC late evening is past midnight in BST', () => {
        expect(utcIsoToUkForm('2026-07-15T23:30:00Z')).toEqual({ date: '2026-07-16', time: '00:30' });
    });

    it('Returns null for an invalid form value', () => {
        expect(ukFormToUtcIso('2026-02-30', '10:00')).toBeNull();
    });
});

describe('formatUkRange', () => {
    it('Shows a window crossing midnight in UK time', () => {
        const text = formatUkRange('2026-01-15T22:00:00Z', '2026-01-16T01:00:00Z');
        expect(text).toMatch(/^15 Jan 2026, 22:00 - 01:00 /);
    });

    it('Shifts summer times by one hour', () => {
        const text = formatUkRange('2026-07-15T09:00:00Z', '2026-07-15T11:00:00Z');
        expect(text).toMatch(/^15 Jul 2026, 10:00 - 12:00 /);
    });

    it('Falls back to the raw values when a timestamp is invalid', () => {
        expect(formatUkRange('nope', '2026-01-15T10:00:00Z')).toBe('nope - 2026-01-15T10:00:00Z');
    });
});
