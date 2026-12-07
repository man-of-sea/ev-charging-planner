export interface ApiErrorPayload {
    error?: {
        code?: string,
        message?: string,
        details?: unknown
    }
}

export interface Charger {
    id: number,
    code: string,
    name: string,
    location: string,
    powerKw: number
}

export interface CalendarBooking {
    start: string,
    end: string,
    mine: boolean
}

export interface Reservation {
    id: string,
    chargerId: number,
    start: string,
    end: string,
    status: string
}

export interface UserReservation {
    id: string,
    chargerId: number,
    chargerName: string,
    start: string,
    end: string
}

export interface CreateReservationInput {
    chargerId: number,
    start: string,
    hours: number
} 

export interface DayMix {
    date: string,
    slotCount: number,
    expectedSlotCount: number,
    complete: boolean,
    mix: Record<string, number> | null,
    cleanPerc: number | null
}

export interface EnergyMixResponse{
    timezone: string,
    days: DayMix[]
}

export interface BestWindowResponse {
    hours: number,
    start: string,
    end: string,
    cleanPerc: number,
    searched: { from: string, to: string }
}
