BEGIN;

-- Event organizer access: remove public role exposure.
REVOKE ALL PRIVILEGES ON TABLE public.event_organizers FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.event_organizers TO authenticated;

DROP POLICY IF EXISTS "Public can view event organizers" ON public.event_organizers;
DROP POLICY IF EXISTS "Event owners can manage event organizers" ON public.event_organizers;

CREATE POLICY "Event team can view organizer records"
  ON public.event_organizers
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.has_event_permission(event_id, 'manage_staff')
  );

DROP POLICY IF EXISTS "Event owners and platform admins can manage organizer records" ON public.event_organizers;
DROP POLICY IF EXISTS "Event owners can insert organizer records" ON public.event_organizers;
DROP POLICY IF EXISTS "Event owners can update organizer records" ON public.event_organizers;
DROP POLICY IF EXISTS "Event owners can delete organizer records" ON public.event_organizers;

CREATE POLICY "Event owners can insert organizer records"
  ON public.event_organizers
  FOR INSERT
  TO authenticated
  WITH CHECK (public.has_event_permission(event_id, 'manage_staff'));

CREATE POLICY "Event owners can update organizer records"
  ON public.event_organizers
  FOR UPDATE
  TO authenticated
  USING (public.has_event_permission(event_id, 'manage_staff'))
  WITH CHECK (public.has_event_permission(event_id, 'manage_staff'));

CREATE POLICY "Event owners can delete organizer records"
  ON public.event_organizers
  FOR DELETE
  TO authenticated
  USING (public.has_event_permission(event_id, 'manage_staff'));

-- Restricted public host-card projection. It omits organizer roles and staff IDs.
DROP VIEW IF EXISTS public.public_event_organizers;
CREATE VIEW public.public_event_organizers AS
SELECT DISTINCT
  eo.event_id,
  p.id AS profile_id,
  p.display_name,
  p.avatar_url,
  p.username
FROM public.event_organizers eo
JOIN public.events e ON e.id = eo.event_id
LEFT JOIN public.profiles p ON p.id = eo.user_id
WHERE e.status = 'published';

REVOKE ALL ON TABLE public.public_event_organizers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.public_event_organizers TO anon, authenticated;

-- Protected participant states are server-only.
-- Protected states blocked from authenticated writes: ticket_holder, ticketed, attended.

DROP POLICY IF EXISTS "Users and event organizers can view participation records" ON public.event_participants;
DROP POLICY IF EXISTS "Users and organizers can view participation records" ON public.event_participants;
CREATE POLICY "Users and permitted organizers can view participation records"
  ON public.event_participants
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.has_event_permission(event_id, 'view_participants')
  );

DROP POLICY IF EXISTS "Authenticated users can participate in events" ON public.event_participants;
DROP POLICY IF EXISTS "Authenticated users can participate in ordinary states" ON public.event_participants;
CREATE POLICY "Authenticated users can participate in ordinary states"
  ON public.event_participants
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (
      (participation_type = 'attendee' AND status = 'attending')
      OR (participation_type = 'registrant' AND status = 'registered')
    )
    AND EXISTS (
      SELECT 1
      FROM public.events e
      WHERE e.id = event_participants.event_id
        AND e.status = 'published'
        AND (
          (participation_type = 'attendee' AND e.participation_model = 'free')
          OR (participation_type = 'registrant' AND e.participation_model = 'registration')
        )
    )
  );

DROP POLICY IF EXISTS "Users can update their own event participation" ON public.event_participants;
DROP POLICY IF EXISTS "Users and organizers can update event participation" ON public.event_participants;
DROP POLICY IF EXISTS "Users and organizers can update ordinary participation" ON public.event_participants;

CREATE POLICY "Users can update own ordinary participation"
  ON public.event_participants
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND participation_type IN ('attendee', 'registrant')
    AND status IN ('attending', 'registered', 'cancelled')
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (
      (participation_type = 'attendee' AND status IN ('attending', 'cancelled'))
      OR (participation_type = 'registrant' AND status IN ('registered', 'cancelled'))
    )
  );

CREATE POLICY "Permitted organizers can update ordinary participation"
  ON public.event_participants
  FOR UPDATE
  TO authenticated
  USING (
    public.has_event_permission(event_id, 'edit_event_settings')
    AND participation_type IN ('attendee', 'registrant')
    AND status IN ('attending', 'registered', 'cancelled')
  )
  WITH CHECK (
    public.has_event_permission(event_id, 'edit_event_settings')
    AND (
      (participation_type = 'attendee' AND status IN ('attending', 'cancelled'))
      OR (participation_type = 'registrant' AND status IN ('registered', 'cancelled'))
    )
  );

DROP POLICY IF EXISTS "Users can remove their own event participation" ON public.event_participants;
DROP POLICY IF EXISTS "Users can remove their own participation" ON public.event_participants;
DROP POLICY IF EXISTS "Users and organizers can delete event participation" ON public.event_participants;
DROP POLICY IF EXISTS "Users and organizers can delete ordinary participation" ON public.event_participants;

CREATE POLICY "Users can delete own ordinary participation"
  ON public.event_participants
  FOR DELETE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND participation_type IN ('attendee', 'registrant')
    AND status IN ('attending', 'registered', 'cancelled')
  );

CREATE POLICY "Permitted organizers can delete ordinary participation"
  ON public.event_participants
  FOR DELETE
  TO authenticated
  USING (
    public.has_event_permission(event_id, 'manage_staff')
    AND participation_type IN ('attendee', 'registrant')
    AND status IN ('attending', 'registered', 'cancelled')
  );

CREATE OR REPLACE FUNCTION public.lock_event_participant_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role', 'supabase_admin')
     OR session_user IN ('postgres', 'service_role', 'supabase_admin')
     OR coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'event_participants.user_id is immutable for API roles';
  END IF;

  IF NEW.event_id IS DISTINCT FROM OLD.event_id THEN
    RAISE EXCEPTION 'event_participants.event_id is immutable for API roles';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.lock_event_participant_identity() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lock_event_participant_identity() TO service_role;

DROP TRIGGER IF EXISTS trg_lock_event_participant_identity ON public.event_participants;
CREATE TRIGGER trg_lock_event_participant_identity
  BEFORE UPDATE ON public.event_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.lock_event_participant_identity();

-- Postgres-backed rate limiting.
CREATE TABLE IF NOT EXISTS public.rate_limits (
  key text NOT NULL CHECK (btrim(key) <> '' AND length(key) <= 256),
  window_start timestamptz NOT NULL,
  window_seconds integer NOT NULL CHECK (window_seconds > 0 AND window_seconds <= 86400),
  request_count integer NOT NULL DEFAULT 1 CHECK (request_count > 0),
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY (key, window_start)
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_expires_at
  ON public.rate_limits (expires_at);

ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_key text,
  p_window_seconds integer,
  p_max_requests integer
)
RETURNS TABLE (
  allowed boolean,
  remaining integer,
  reset_at timestamptz,
  current_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_window_start timestamptz;
  v_expires_at timestamptz;
  v_count integer;
BEGIN
  IF p_key IS NULL OR btrim(p_key) = '' OR p_key <> btrim(p_key) OR length(p_key) > 256 THEN
    RAISE EXCEPTION 'Invalid rate limit key' USING ERRCODE = '22023';
  END IF;

  IF p_window_seconds IS NULL OR p_window_seconds <= 0 OR p_window_seconds > 86400 THEN
    RAISE EXCEPTION 'Invalid rate limit window' USING ERRCODE = '22023';
  END IF;

  IF p_max_requests IS NULL OR p_max_requests <= 0 OR p_max_requests > 10000 THEN
    RAISE EXCEPTION 'Invalid rate limit max requests' USING ERRCODE = '22023';
  END IF;

  v_window_start := to_timestamp(
    floor(extract(epoch FROM v_now) / p_window_seconds) * p_window_seconds
  );
  v_expires_at := v_window_start + make_interval(secs => p_window_seconds);

  INSERT INTO public.rate_limits AS rl (
    key,
    window_start,
    window_seconds,
    request_count,
    expires_at,
    updated_at
  )
  VALUES (
    p_key,
    v_window_start,
    p_window_seconds,
    1,
    v_expires_at,
    v_now
  )
  ON CONFLICT (key, window_start) DO UPDATE
  SET request_count = LEAST(rl.request_count + 1, p_max_requests + 1),
      updated_at = v_now
  RETURNING rl.request_count INTO v_count;

  allowed := v_count <= p_max_requests;
  remaining := GREATEST(0, p_max_requests - v_count);
  reset_at := v_expires_at;
  current_count := v_count;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer)
  TO service_role;

COMMIT;
