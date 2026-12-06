CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE chargers (
    id       serial PRIMARY KEY,
    code     text NOT NULL UNIQUE,
    name     text NOT NULL,
    location text NOT NULL,
    power_kw integer NOT NULL check(power_kw > 0)
);

CREATE TABLE reservations (
    id uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    charger_id       integer NOT NULL REFERENCES chargers(id),
    user_id uuid     NOT NULL,
    period tstzrange NOT NULL,
    status text      NOT NULL DEFAULT 'active'
                     CHECK (status IN ('active', 'cancelled')),
    created_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT       no_overlap EXCLUDE USING gist (
        charger_id WITH =,
        period     WITH &&
    ) WHERE (status = 'active')
);

CREATE INDEX reservations_user_idx ON reservations (user_id);