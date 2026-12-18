-- What the session was for, e.g. "Write report". Set on work sessions; breaks leave it NULL.
ALTER TABLE public.tickfocus_sessions
  ADD COLUMN name text CHECK (char_length(name) <= 200);
