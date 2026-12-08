import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { API, server } from '../test/server';
import { ApiError, apiFetch } from './client';

describe('apiFetch', () => {
    it('Returns parsed JSON on success', async () => {
        server.use(http.get(`${API}/api/health`, () => HttpResponse.json({ status: 'ok' })));
        await expect(apiFetch('/api/health')).resolves.toEqual({ status: 'ok' });
    });

    it('Returns undefined for 204 No Content', async () => {
        server.use(http.delete(`${API}/api/reservations/1`, () => new HttpResponse(null, { status: 204 })));
        await expect(apiFetch('/api/reservations/1', { method: 'DELETE' })).resolves.toBeUndefined();
    });

    it('Maps the API error payload onto ApiError, including details', async () => {
        const details = [{ start: '2026-01-15T10:00:00Z', end: '2026-01-15T12:00:00Z' }];
        server.use(
            http.post(`${API}/api/reservations`, () =>
                HttpResponse.json(
                    { error: { code: 'SLOT_TAKEN', message: 'Taken', details } },
                    { status: 409 }
                )
            )
        );

        const err = await apiFetch('/api/reservations', { method: 'POST', body: {} }).catch((e) => e);
        expect(err).toBeInstanceOf(ApiError);
        expect(err).toMatchObject({ status: 409, code: 'SLOT_TAKEN', message: 'Taken', details });
    });

    it('Reports a non-JSON error response as UNEXPECTED_RESPONSE', async () => {
        server.use(http.get(`${API}/api/chargers`, () => new HttpResponse('Bad gateway', { status: 502 })));
        await expect(apiFetch('/api/chargers')).rejects.toMatchObject({
            status: 502,
            code: 'UNEXPECTED_RESPONSE',
        });
    });

    it('Reports a failed connection as NETWORK', async () => {
        server.use(http.get(`${API}/api/chargers`, () => HttpResponse.error()));
        await expect(apiFetch('/api/chargers')).rejects.toMatchObject({ status: 0, code: 'NETWORK' });
    });

    it('Sends the same anonymous X-User-Id on every request', async () => {
        const seen: Array<string | null> = [];
        server.use(
            http.get(`${API}/api/reservations`, ({ request }) => {
                seen.push(request.headers.get('X-User-Id'));
                return HttpResponse.json([]);
            })
        );

        await apiFetch('/api/reservations');
        await apiFetch('/api/reservations');

        expect(seen[0]).toMatch(/^[0-9a-f-]{36}$/);
        expect(seen[1]).toBe(seen[0]);
    });
});
