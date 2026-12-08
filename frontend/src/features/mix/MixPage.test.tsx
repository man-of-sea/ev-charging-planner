import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { API, server } from '../../test/server';
import { renderPage } from '../../test/render';
import { MixPage } from './MixPage';

function day(date: string, cleanPerc: number | null, slotCount = 48) {
    return {
        date,
        slotCount,
        expectedSlotCount: 48,
        complete: slotCount === 48,
        mix: cleanPerc === null ? null : { wind: cleanPerc, gas: 100 - cleanPerc },
        cleanPerc,
    };
}

describe('MixPage', () => {
    it('Marks only the cleanest day', async () => {
        server.use(
            http.get(`${API}/api/energy/mix`, () =>
                HttpResponse.json({
                    timezone: 'Europe/London',
                    days: [day('2026-01-15', 41.2), day('2026-01-16', 63.8), day('2026-01-17', 55)],
                })
            )
        );

        renderPage(<MixPage />);

        expect(await screen.findByText('63.8%')).toBeInTheDocument();
        expect(screen.getAllByText('Cleanest')).toHaveLength(1);
        expect(screen.getByText('Cleanest').parentElement).toHaveTextContent('Fri 16 Jan');
    });

    it('Does not crown a day whose forecast covers only part of it', async () => {
        server.use(
            http.get(`${API}/api/energy/mix`, () =>
                HttpResponse.json({
                    timezone: 'Europe/London',
                    days: [day('2026-01-15', 51.7), day('2026-01-16', 63.7), day('2026-01-17', 74.5, 9)],
                })
            )
        );

        renderPage(<MixPage />);

        await screen.findByText('74.5%');
        expect(screen.getAllByText('Cleanest')).toHaveLength(1);
        expect(screen.getByText('Cleanest').parentElement).toHaveTextContent('Fri 16 Jan');
    });

    it('Flags a partial forecast and a day with no data', async () => {
        server.use(
            http.get(`${API}/api/energy/mix`, () =>
                HttpResponse.json({
                    timezone: 'Europe/London',
                    days: [day('2026-01-15', 50), day('2026-01-16', 60, 20), day('2026-01-17', null, 0)],
                })
            )
        );

        renderPage(<MixPage />);

        expect(await screen.findByText('Forecast covers 10 of 24 hours')).toBeInTheDocument();
        expect(screen.getByText('No data yet')).toBeInTheDocument();
    });

    it('Shows the server error message when the forecast is unavailable', async () => {
        server.use(
            http.get(`${API}/api/energy/mix`, () =>
                HttpResponse.json(
                    { error: { code: 'UPSTREAM_UNAVAILABLE', message: 'Carbon intensity forecast is currently unavailable' } },
                    { status: 503 }
                )
            )
        );

        renderPage(<MixPage />);

        expect(await screen.findByText(/forecast is currently unavailable/i)).toBeInTheDocument();
    });
});
