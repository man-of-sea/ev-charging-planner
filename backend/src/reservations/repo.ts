import pool from "../db/pool.js"

export interface ChargerRow {
    id: number,
    code: string,
    name: string,
    location: string,
    power_kw: number 
}

export interface CalendarBookingRow {
    start_at: Date;
    end_at: Date;
    mine: boolean | null;
}

export interface ConflictRow {
    start_at: Date;
    end_at: Date;
}

export interface ReservationRow {
    id: string;
    charger_id: number;
    start_at: Date;
    end_at: Date;
    status: string;
}

export interface UserReservationRow {
    id: string;
    charger_id: number;
    charger_name: string;
    start_at: Date;
    end_at: Date;
}

export interface CancelCheckRow {
    status: string;
    end_at: Date;
}

export async function findAllChargers() : Promise<ChargerRow[]> {
    const { rows } = await pool.query<ChargerRow>(
        `SELECT id, code, name, location, power_kw
         FROM chargers 
         ORDER BY id ASC
        ` 
    );
    return rows;
}

export async function chargerExists(chargerId: number) : Promise<boolean> {
    const { rowCount } = await pool.query(
        "SELECT 1 FROM chargers WHERE id =$1",
        [chargerId]
    );
    return (rowCount ?? 0) > 0;
}

export async function findBookingsInRange(
    chargerId: number,
    userId: string | null,
    fromIso: string,
    toIso: string
) : Promise<CalendarBookingRow[]> {
    const { rows } = await pool.query<CalendarBookingRow>(
        `SELECT lower(period) AS start_at,
                upper(period) AS end_at,
                (user_id = $2) AS mine
        FROM    reservations
        WHERE   charger_id = $1
                AND status = 'active'
                AND period && tstzrange($3, $4, '[)')
        ORDER BY start_at`,
        [chargerId, userId, fromIso, toIso]
    );
    return rows;
}

export async function findOverlappingActive(
    chargerId: number,
    startIso: string,
    endIso: string
): Promise<ConflictRow[]> {
    const { rows } = await pool.query<ConflictRow>(
        `SELECT  lower(period) AS start_at,
                 upper(period) AS end_at
        FROM     reservations
        WHERE    charger_id = $1
                 AND status = 'active'
                 AND period && tstzrange($2, $3, '[)')
        ORDER BY start_at`,
        [chargerId, startIso, endIso]
    );
    return rows;
}

export async function insertReservation(
    chargerId: number,
    userId: string,
    startIso: string,
    endIso: string
): Promise<ReservationRow> {
    const { rows } = await pool.query<ReservationRow>(
        `INSERT INTO reservations (charger_id, user_id, period)
        VALUES ($1, $2, tstzrange($3, $4, '[)'))
        RETURNING   id,
                    charger_id,
                    lower(period) AS start_at,
                    upper(period) AS end_at,
                    status`,
        [chargerId, userId, startIso, endIso]
    );
    
    const row = rows[0];
    if (!row) {
        throw new Error("INSERT into reservations returned no row");
    }
    return row;
}

export async function findActiveByUser(
    userId: string
): Promise<UserReservationRow[]> {
    const { rows } = await pool.query<UserReservationRow>(
        `SELECT r.id,
                r.charger_id,
                c.name AS charger_name,
                lower(r.period) AS start_at,
                upper(r.period) AS end_at
        FROM    reservations r
        JOIN    chargers c ON c.id = r.charger_id
        WHERE   r.user_id = $1
            AND r.status = 'active'
        ORDER BY start_at ASC`,
        [userId]
    );
    return rows;
}

export async function findReservationForCancel(
    reservationId: string,
    userId: string 
) : Promise<CancelCheckRow | null> {
    const { rows } = await pool.query<CancelCheckRow>(
        `SELECT status, upper(period) AS end_at
        FROM    reservations
        WHERE   id = $1
            AND user_id = $2`,
        [reservationId, userId]
    );
    return rows[0] ?? null;
}

export async function markReservationCancelled(
    reservationId: string
) : Promise<void> {
    await pool.query(
        "UPDATE reservations SET status = 'cancelled' WHERE id = $1",
        [reservationId]
    );
}