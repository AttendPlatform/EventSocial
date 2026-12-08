-- Restore authenticated table-level SELECT required by privacy-aware
-- attendance queries. Existing RLS policies remain enabled and unchanged.
GRANT SELECT ON TABLE public.event_participants TO authenticated;
