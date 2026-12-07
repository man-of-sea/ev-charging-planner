import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "./client";
import type { BestWindowResponse, EnergyMixResponse, Charger, CalendarBooking, UserReservation, CreateReservationInput, Reservation } from "./types";

export function useMix() {
    return useQuery({
        queryKey: ['mix'],
        queryFn: () => apiFetch<EnergyMixResponse>('/api/energy/mix'),
    });
}

export function useBestWindow(hours: number) {
    return useQuery({
        queryKey: ['window', hours],
        queryFn: () => apiFetch<BestWindowResponse>(`/api/energy/best-window?hours=${hours}`),
        enabled: hours >= 1 && hours <= 6,
        placeholderData: keepPreviousData
    });
}

export function useChargers() {
    return useQuery({
        queryKey: ['chargers'],
        queryFn: () => apiFetch<Charger[]>('/api/chargers'),
    });
}

export function useChargerBookings(chargerId: number | null, from: string, to: string) {
    return useQuery({
        queryKey: ['bookings', chargerId, from, to],
        queryFn: () => {
            const params = new URLSearchParams({ from, to });
            return apiFetch<CalendarBooking[]>(
                `/api/chargers/${chargerId}/bookings?${params.toString()}`
            );
        },
        enabled: chargerId !== null && Boolean(from) && Boolean(to),
    });
}

export function useReservations() {
    return useQuery({
        queryKey: ['reservations'],
        queryFn: () => apiFetch<UserReservation[]>('/api/reservations'),
    });
}

export function useCreateReservation() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (input: CreateReservationInput) => apiFetch<Reservation>('/api/reservations', {
            method: 'POST',
            body: input,
        }),
        onSuccess: (_data, variables) => {
            queryClient.invalidateQueries({ queryKey: ['reservations'] });
            queryClient.invalidateQueries({ queryKey: ['bookings', variables.chargerId] });
        },
    });
}

export function useCancelReservation() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (reservationId: string) => apiFetch<void>(`/api/reservations/${reservationId}`, {
            method: 'DELETE',
        }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['reservations'] });
            queryClient.invalidateQueries({ queryKey: ['bookings'] });
        }
    });
}