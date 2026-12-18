-- TickFocus: one row per work or break session.
-- Lives in the public schema; table names are prefixed with tickfocus_ to avoid
-- clashing with other apps that share the database.

CREATE TABLE public.tickfocus_sessions (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  started_at  timestamptz  NOT NULL,
  ended_at    timestamptz  NOT NULL,
  phase       text         NOT NULL CHECK (phase IN ('work', 'break')),
  planned_min numeric(5,2) NOT NULL CHECK (planned_min > 0),
  actual_min  numeric(7,2) NOT NULL CHECK (actual_min >= 0),
  outcome     text         NOT NULL CHECK (outcome IN ('completed', 'skipped', 'reset', 'quit')),
  host        text         NOT NULL, -- machine the session ran on
  created_at  timestamptz  NOT NULL DEFAULT now(),
  CHECK (ended_at >= started_at),
  -- Lets the app and the CSV import insert the same session safely (no duplicates).
  UNIQUE (host, started_at, phase)
);

CREATE INDEX tickfocus_sessions_started_at_idx ON public.tickfocus_sessions (started_at);
