import { DateTime } from "luxon";
import { formatUkDateTime, formatUkTime, UK_ZONE, ukFormToUtcIso, utcIsoToUkForm } from "../../lib/time"
import { useSearchParams } from "react-router";
import { useCancelReservation, useChargerBookings, useChargers, useCreateReservation, useReservations } from "../../api/queries";
import { useMemo, useState } from "react";
import { ApiError } from "../../api/client";
import FullCalendar from '@fullcalendar/react'
import classicTheme from '@fullcalendar/react/themes/classic';
import timeGridPlugin from '@fullcalendar/react/timegrid';
import interactionPlugin from '@fullcalendar/react/interaction';
import type { DateSelectInfo, DatesSetInfo } from '@fullcalendar/react';
import type { FormEvent } from 'react'
import '@fullcalendar/react/skeleton.css';
import '@fullcalendar/react/themes/classic/theme.css';
import '@fullcalendar/react/themes/classic/palette.css';

const TIME_SLOTS = Array.from({ length: 48 }, (_, i) => {
    const hh = String(Math.floor(i / 2)).padStart(2, '0');
    const mm = i % 2 === 0 ? '00' : '30';
    return `${hh}:${mm}`
});

const DURATION_HOURS = [1, 2, 3, 4, 5, 6] as const;

function getInitialSlotUk() {
    const nextHour = DateTime.now()
        .setZone(UK_ZONE)
        .plus({ hours: 1 })
        .set({ minute: 0, second: 0, millisecond: 0});
    return {
        date: nextHour.toFormat('yyyy-MM-dd'),
        time: nextHour.toFormat('HH:mm'),
    };
}

export function ReservationsPage() {
    const [searchParams] = useSearchParams();
    const chargersQuery = useChargers();
    const reservationsQuery = useReservations();
    const createMutation = useCreateReservation();
    const cancelMutation = useCancelReservation();

    // The charger the user clicked; until they pick one, default to the first charger.
    const [pickedChargerId, setPickedChargerId] = useState<number | null>(null);
    const selectedChargerId = pickedChargerId ?? chargersQuery.data?.[0]?.id ?? null;

    const [visibleRange, setVisibleRange] = useState<{ from: string, to: string }>(() => {
        const startOfWeek = DateTime.now().setZone(UK_ZONE).startOf('week').toUTC();
        return {
            from: startOfWeek.toISO()!,
            to: startOfWeek.plus({ days: 7 }).toISO()!,
        };
    });

    const [date, setDate] = useState<string>(() => {
        const paramStart = searchParams.get('start');
        return paramStart ? utcIsoToUkForm(paramStart).date : getInitialSlotUk().date;
    });

    const [time, setTime] = useState<string>(() => {
        const paramStart = searchParams.get('start');
        return paramStart ? utcIsoToUkForm(paramStart).time : getInitialSlotUk().time;
    });

    const [hours, setHours] = useState<number>(() => {
        const raw = Number(searchParams.get('hours'));
        return Number.isInteger(raw) && raw >= 1 && raw <= 6 ? raw : 2
    });

    const [formError, setFormError] = useState<string | null>(null);

    const bookingsQuery = useChargerBookings(
        selectedChargerId,
        visibleRange.from,
        visibleRange.to
    );

    const selectedCharger = useMemo(
        () => chargersQuery.data?.find((c) => c.id === selectedChargerId) ?? null,
        [chargersQuery.data, selectedChargerId]
    );

    const calendarEvents = useMemo(() => {
        return (bookingsQuery.data ?? []).map((b) => ({
            title: b.mine ? 'Your booking' : 'Booked',
            start: b.start,
            end: b.end,
            color: b.mine ? '#059669' : '#64748b',
            className: b.mine ? 'mine' : 'taken',
        }));
    }, [bookingsQuery.data]);

    function handleCalendarSelect(info: DateSelectInfo) {
        const startIso = info.start.toISOString();
        const { date: nextDate, time: nextTime } = utcIsoToUkForm(startIso);
        const rawHours = (info.end.getTime() - info.start.getTime()) / 3_600_000;
        const clampedHours = Math.min(6, Math.max(1, Math.round(rawHours)));

        setDate(nextDate);
        setTime(nextTime);
        setHours(clampedHours);
        setFormError(null);
    }

    function handleDateSet(arg: DatesSetInfo) {
        setVisibleRange({
            from: arg.start.toISOString(),
            to: arg.end.toISOString(),
        });
    }

    function formatApiError(err: unknown) : string {
        if (err instanceof ApiError && err.code === 'SLOT_TAKEN') {
            const code = selectedCharger?.code ?? 'This charger';
            const conflicts = Array.isArray(err.details)
                ? (err.details as Array<{ start: string, end: string }>)
                : [];

            if (conflicts.length > 0) {
                const first = conflicts[0];
                const range = `${formatUkTime(first.start)} - ${formatUkTime(first.end)}`;
                const day = formatUkDateTime(first.start);
                return `${code} is already booked ${range} (${day}). Pick another time or another charger.`
            }
            return `${code} is already booked for that slot. Pick another time or another charger.`;
        }
        if (err instanceof Error) { return err.message; }
        return 'Could not create reservation.';
    }

    function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setFormError(null);

        if (selectedChargerId === null) {
            setFormError('Please select a charger first.');
            return;
        }

        const startUtcIso = ukFormToUtcIso(date, time);
        if (!startUtcIso) { 
            setFormError('Invalid date or time.');
            return;
        }

        const startDt = DateTime.fromISO(startUtcIso, { setZone: true });
        const now = DateTime.utc();

        if ((startDt.minute !== 0 && startDt.minute != 30) || startDt.second !== 0) {
            setFormError('Start time must be on a :00 or :30 boundary.');
            return;
        } 

        if (startDt < now) {
            setFormError('Start time must be in the future.');
            return;
        }

        if (startDt > now.plus({ days: 30 })) {
            setFormError('Start cannot be more than 30 days ahead.');
            return;
        }

        createMutation.mutate(
            { chargerId: selectedChargerId, start: startUtcIso, hours },
            {
                onError: (err) => setFormError(formatApiError(err)),
            }
        );
    }

    function handleCancel(id: string) {
        if (!window.confirm('Cancel this reservation?')) { return; }
        cancelMutation.mutate(id);
    }

    const sortedReservations = useMemo(() => {
        const list = [...(reservationsQuery.data ?? [])];
        // Split relative to when the list was fetched, so render stays pure.
        const nowMs = reservationsQuery.dataUpdatedAt;
        const upcoming = list
            .filter((r) => new Date(r.end).getTime() > nowMs)
            .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
        const past = list
            .filter((r) => new Date(r.end).getTime() <= nowMs)
            .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
        return { upcoming, past };
    }, [reservationsQuery.data, reservationsQuery.dataUpdatedAt]);

    return (
        <section className="space-y-8">
            <div>
                <h1 className="text-2xl font-bold">Charger Reservations</h1>
                <p className="text-xs text-slate-500">All calendar slots and times are shown in UK time.</p>
            </div>

            <div>
                <h2 className="mb-2 text-sm font-semibold text-slate-700">1. Select a charger</h2>
                {chargersQuery.isPending && <p>Loading charger...</p>}
                {chargersQuery.isError && (
                    <p className="text-red-600">{chargersQuery.error.message}</p>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {(chargersQuery.data ?? []).map((charger) => {
                        const active = charger.id === selectedChargerId;
                        return (
                            <button
                                key={charger.id}
                                type="button"
                                onClick={() => {
                                    setPickedChargerId(charger.id);
                                    setFormError(null);
                                }}
                                className={`rounded-lg border p-3 text-left transition ${
                                    active
                                    ? 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600'
                                    : 'border-slate-200 bg-white hover:border-slate-300' 
                                }`}
                            >
                                <div className="flex items-center justify-between">
                                    <span className="font-semibold text-slate-900">{charger.name}</span>
                                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                                        {charger.code}
                                    </span>
                                </div>
                                <p className="mt-1 text-xs text-slate-600">{charger.location}</p>
                                <p className="mt-1 text-xs font-medium text-emerald-700">
                                    {charger.powerKw} kW
                                </p>
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-white p-3 lg:col-span-2">
                    <FullCalendar
                        plugins={[classicTheme, timeGridPlugin, interactionPlugin]}
                        initialView="timeGridWeek"
                        timeZone="Europe/London"
                        slotDuration="00:30"
                        selectable
                        nowIndicator
                        selectAllow={(info) => info.start >= new Date()}
                        events={calendarEvents}
                        select={handleCalendarSelect}
                        datesSet={handleDateSet}
                        height="auto"
                    />
                </div>

                <form
                    onSubmit={handleSubmit}
                    className="h-fit space-y-4 rounded-lg border border-slate-200 bg-white p-4"
                >
                    <h2 className="text-base font-semibold">
                        Book {selectedCharger?.code ?? 'Charger'}
                    </h2>

                    <div>
                        <label htmlFor="res-date" className="block text-xs font-medium text-slate-700">
                            Date (UK time)
                        </label>
                        <input
                            id="res-date"
                            type="date"
                            value={date}
                            onChange={(e) => setDate(e.target.value)}
                            required
                            className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
                        />
                    </div>

                    <div>
                        <label htmlFor="res-time" className="block text-xs font-medium text-slate-700">
                            Start time (UK time)
                        </label>
                        <select
                            id="res-time"
                            value={time}
                            onChange={(e) => setTime(e.target.value)}
                            className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
                        >
                            {TIME_SLOTS.map((slot) => (
                                <option key={slot} value={slot}>
                                    {slot}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label htmlFor="res-hours" className="block text-xs font-medium text-slate-700">
                            Duration (hours)
                        </label>
                        <select
                            id="res-hours"
                            value={hours}
                            onChange={(e) => setHours(Number(e.target.value))}
                            className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
                        >
                            {DURATION_HOURS.map((h) => (
                                <option key={h} value={h}>
                                    {h} {h === 1 ? 'hour' : 'hours'}
                                </option>
                            ))}
                        </select>
                    </div>

                    {formError && (
                        <div className="rounded border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                            {formError}
                        </div>
                    )}

                    {createMutation.isSuccess && !formError && (
                        <div className="rounded border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800">
                            Reservation confirmed!
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={createMutation.isPending || selectedChargerId === null}
                        className="w-full rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                        {createMutation.isPending ? 'Booking...' : 'Confirm booking'}
                    </button>
                </form>
            </div>

            <div className="space-y-3">
                <h2 className="text-lg font-semibold">My Reservations</h2>

                {reservationsQuery.isPending && <p>Loading your reservations...</p>}
                {reservationsQuery.isError && (
                    <p className="text-red-600">{reservationsQuery.error.message}</p>
                )}

                {reservationsQuery.data && reservationsQuery.data.length === 0 && (
                    <p className="text-sm text-slate-500">You have no active reservations yet.</p>
                )}

                <ul className="space-y-2">
                    {sortedReservations.upcoming.map((res) => (
                        <li
                            key={res.id}
                            className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-3"
                        >
                            <div>
                                <p className="font-medium text-slate-900">{res.chargerName}</p>
                                <p className="text-sm text-slate-600">
                                    {formatUkDateTime(res.start)} {' - '} {formatUkTime(res.end)} (UK time)
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={() => handleCancel(res.id)}
                                disabled={cancelMutation.isPending}
                                className="rounded border border-red-300 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                            >
                                Cancel
                            </button>
                        </li>    
                    ))}

                    {sortedReservations.past.map((res) => (
                        <li
                            key={res.id}
                            className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-100 p-3 opacity-60"
                        >
                            <div>
                                <p className="font-medium text-slate-700">{res.chargerName}</p>
                                <p className="text-sm text-slate-500">
                                    {formatUkDateTime(res.start)} {' - '} {formatUkTime(res.end)} (UK time).
                                    Finished
                                </p>
                            </div>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    );
}