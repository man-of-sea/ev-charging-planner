import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { DateTime } from 'luxon';
import { API, server } from '../../test/server';
import { renderPage } from '../../test/render';
import { ReservationsPage } from './ReservationPage';

vi.mock('@fullcalendar/react', () => ({ default: () => <div data-testid="calendar" /> }));
vi.mock('@fullcalendar/react/themes/classic', () => ({ default: {} }));
vi.mock('@fullcalendar/react/timegrid', () => ({ default: {} }));
vi.mock('@fullcalendar/react/interaction', () => ({ default: {} }));

const CHARGERS = [
    { id: 1, code: 'CHG001', name: 'Charger 1', location: 'Location 1', powerKw: 150 },
    { id: 2, code: 'CHG002', name: 'Charger 2', location: 'Location 2', powerKw: 50 },
];

const FUTURE_START = DateTime.utc()
    .plus({ days: 2 })
    .set({ hour: 10, minute: 0, second: 0, millisecond: 0 });
const FUTURE_START_ISO = FUTURE_START.toISO({ suppressMilliseconds: true })!;

function route(startIso: string, hours = 2) {
    return `/reservations?${new URLSearchParams({ start: startIso, hours: String(hours) })}`;
}

function renderReservations(startIso = FUTURE_START_ISO, hours = 2) {
    return renderPage(<ReservationsPage />, { route: route(startIso, hours), path: '/reservations' });
}

beforeEach(() => {
    server.use(
        http.get(`${API}/api/chargers`, () => HttpResponse.json(CHARGERS)),
        http.get(`${API}/api/chargers/:id/bookings`, () => HttpResponse.json([])),
        http.get(`${API}/api/reservations`, () => HttpResponse.json([]))
    );
});

describe('ReservationsPage', () => {
    it('Books the charger the user picked for the time from the URL', async () => {
        let body: unknown = null;
        server.use(
            http.post(`${API}/api/reservations`, async ({ request }) => {
                body = await request.json();
                return HttpResponse.json(
                    { id: 'r1', chargerId: 2, start: FUTURE_START_ISO, end: FUTURE_START_ISO },
                    { status: 201 }
                );
            })
        );

        renderReservations(FUTURE_START_ISO, 3);
        await userEvent.click(await screen.findByRole('button', { name: /Charger 2/ }));
        await userEvent.click(screen.getByRole('button', { name: /confirm booking/i }));

        expect(await screen.findByText(/reservation confirmed/i)).toBeInTheDocument();
        expect(body).toMatchObject({ chargerId: 2, hours: 3 });
        expect(DateTime.fromISO((body as { start: string }).start).toMillis()).toBe(FUTURE_START.toMillis());
    });

    it('Explains which booking is in the way when the slot is taken', async () => {
        const conflictEnd = FUTURE_START.plus({ hours: 2 }).toISO({ suppressMilliseconds: true });
        server.use(
            http.post(`${API}/api/reservations`, () =>
                HttpResponse.json(
                    {
                        error: {
                            code: 'SLOT_TAKEN',
                            message: 'overlap',
                            details: [{ start: FUTURE_START_ISO, end: conflictEnd }],
                        },
                    },
                    { status: 409 }
                )
            )
        );

        renderReservations();
        await screen.findByRole('button', { name: /Charger 1/ });
        await userEvent.click(screen.getByRole('button', { name: /confirm booking/i }));

        const message = await screen.findByText(/CHG001 is already booked/);
        expect(message).toHaveTextContent(/pick another time or another charger/i);
    });

    it('Rejects a start time in the past without calling the API', async () => {
        const past = DateTime.utc().minus({ days: 1 }).set({ minute: 0, second: 0, millisecond: 0 });
        renderReservations(past.toISO({ suppressMilliseconds: true })!);

        await screen.findByRole('button', { name: /Charger 1/ });
        await userEvent.click(screen.getByRole('button', { name: /confirm booking/i }));

        expect(await screen.findByText(/must be in the future/i)).toBeInTheDocument();
    });

    it('Lists my reservations and cancels one after confirmation', async () => {
        let deletedId: string | null = null;
        const end = FUTURE_START.plus({ hours: 2 }).toISO({ suppressMilliseconds: true });
        server.use(
            http.get(`${API}/api/reservations`, () =>
                HttpResponse.json([
                    { id: 'r1', chargerId: 1, chargerName: 'Charger 1', start: FUTURE_START_ISO, end },
                ])
            ),
            http.delete(`${API}/api/reservations/:id`, ({ params }) => {
                deletedId = String(params.id);
                return new HttpResponse(null, { status: 204 });
            })
        );
        vi.spyOn(window, 'confirm').mockReturnValue(true);

        renderReservations();
        await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

        await vi.waitFor(() => expect(deletedId).toBe('r1'));
        expect(window.confirm).toHaveBeenCalled();
    });

    it('Does not cancel when the user backs out of the confirmation', async () => {
        const end = FUTURE_START.plus({ hours: 2 }).toISO({ suppressMilliseconds: true });
        server.use(
            http.get(`${API}/api/reservations`, () =>
                HttpResponse.json([
                    { id: 'r1', chargerId: 1, chargerName: 'Charger 1', start: FUTURE_START_ISO, end },
                ])
            )
        );
        let deleteCalled = false;
        server.use(
            http.delete(`${API}/api/reservations/:id`, () => {
                deleteCalled = true;
                return new HttpResponse(null, { status: 204 });
            })
        );
        vi.spyOn(window, 'confirm').mockReturnValue(false);

        renderReservations();
        await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

        expect(window.confirm).toHaveBeenCalled();
        expect(deleteCalled).toBe(false);
    });
});
