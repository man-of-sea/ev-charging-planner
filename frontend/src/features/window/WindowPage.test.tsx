import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { API, server } from '../../test/server';
import { renderPage } from '../../test/render';
import { WindowPage } from './WindowPage';

function windowResponse(hours: number) {
    return {
        hours,
        start: '2026-01-15T22:00:00Z',
        end: `2026-01-16T${String(hours - 2).padStart(2, '0')}:00:00Z`,
        cleanPerc: 71.25,
        searched: { from: '2026-01-15T00:00:00Z', to: '2026-01-17T00:00:00Z' },
    };
}

describe('WindowPage', () => {
    it('shows the best window with its start, end and clean share', async () => {
        server.use(http.get(`${API}/api/energy/best-window`, () => HttpResponse.json(windowResponse(2))));

        renderPage(<WindowPage />);

        expect(await screen.findByText(/15 Jan 2026, 22:00 - 00:00/)).toBeInTheDocument();
        expect(screen.getByText('71.3%')).toBeInTheDocument();
    });

    it('asks the API for the duration the user picks', async () => {
        const requested: Array<string | null> = [];
        server.use(
            http.get(`${API}/api/energy/best-window`, ({ request }) => {
                const hours = new URL(request.url).searchParams.get('hours');
                requested.push(hours);
                return HttpResponse.json(windowResponse(Number(hours)));
            })
        );

        renderPage(<WindowPage />);
        await screen.findByText(/71.3%/);

        const group = screen.getByRole('group', { name: /charging duration/i });
        await userEvent.click(within(group).getByRole('button', { name: '4 h' }));

        expect(await screen.findByText(/22:00 - 02:00/)).toBeInTheDocument();
        expect(requested).toEqual(['2', '4']);
    });

    it('explains when the forecast is too short instead of showing a raw error', async () => {
        server.use(
            http.get(`${API}/api/energy/best-window`, () =>
                HttpResponse.json(
                    { error: { code: 'NOT_ENOUGH_DATA', message: 'raw message' } },
                    { status: 422 }
                )
            )
        );

        renderPage(<WindowPage />);

        expect(await screen.findByText(/not enough forecast data/i)).toBeInTheDocument();
        expect(screen.queryByText('raw message')).not.toBeInTheDocument();
    });

    it('opens the reservation form pre-filled with the found window', async () => {
        server.use(http.get(`${API}/api/energy/best-window`, () => HttpResponse.json(windowResponse(2))));

        renderPage(<WindowPage />);
        await userEvent.click(await screen.findByRole('button', { name: /book this window/i }));

        const url = new URL(screen.getByTestId('location').textContent!, 'http://app.test');
        expect(url.pathname).toBe('/reservations');
        expect(url.searchParams.get('start')).toBe('2026-01-15T22:00:00Z');
        expect(url.searchParams.get('hours')).toBe('2');
    });
});
