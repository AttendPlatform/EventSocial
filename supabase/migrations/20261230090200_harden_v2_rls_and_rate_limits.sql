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

CREATE POLICY "Event owners and platform admins can manage organizer records"
  ON public.event_organizers
  FOR ALL
  TO authenticated
  USING (
    public.has_event_permission(event_id, 'manage_staff')
  )
  WITH CHECK (
    public.has_event_permission(event_id, 'manage_staff')
  );

-- Restricted public host-card projection. It omits organizer roles and staff details.
DROP VIEW IF EXISTS public.public_event_organizers CASCADE;
CREATE OR REPLACE VIEW public.public_event_organizers AS
SELECT DISTINCT
  eo.event_id,
  eo.user_id,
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
DROP POLICY IF EXISTS "Authenticated users can participate in events" ON public.event_participants;
CREATE POLICY "Authenticated users can participate in ordinary states"
  ON public.event_participants
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND status IN ('attending', 'registered')
    AND participation_type IN ('attendee', 'registrant')
    AND EXISTS (
      SELECT 1
      FROM public.events e
      WHERE e.id = event_participants.event_id
        AND e.status = 'published'
    )
  );

DROP POLICY IF EXISTS "Users and organizers can update event participation" ON public.event_participants;
CREATE POLICY "Users and organizers can update ordinary participation"
  ON public.event_participants
  FOR UPDATE
  TO authenticated
  USING (
    participation_type IN ('attendee', 'registrant')
    AND status IN ('attending', 'registered', 'cancelled')
    AND (
      user_id = (SELECT auth.uid())
      OR EXISTS (
        SELECT 1
        FROM public.events e
        WHERE e.id = event_participants.event_id
          AND e.creator_id = (SELECT auth.uid())
      )
      OR EXISTS (
        SELECT 1
        FROM public.event_organizers eo
        WHERE eo.event_id = event_participants.event_id
          AND eo.user_id = (SELECT auth.uid())
      )
    )
  )
  WITH CHECK (
    participation_type IN ('attendee', 'registrant')
    AND status IN ('attending', 'registered', 'cancelled')
  );

DROP POLICY IF EXISTS "Users and organizers can delete event participation" ON public.event_participants;
CREATE POLICY "Users and organizers can delete ordinary participation"
  ON public.event_participants
  FOR DELETE
  TO authenticated
  USING (
    (
      user_id = (SELECT auth.uid())
      AND participation_type IN ('attendee', 'registrant')
      AND status IN ('attending', 'registered', 'cancelled')
    )
    OR (
      participation_type IN ('attendee', 'registrant')
      AND status IN ('attending', 'registered', 'cancelled')
      AND EXISTS (
        SELECT 1
        FROM public.events e
        WHERE e.id = event_participants.event_id
          AND e.creator_id = (SELECT auth.uid())
      )
    )
    OR (
      participation_type IN ('attendee', 'registrant')
      AND status IN ('attending', 'registered', 'cancelled')
      AND EXISTS (
        SELECT 1
        FROM public.event_organizers eo
        WHERE eo.event_id = event_participants.event_id
          AND eo.user_id = (SELECT auth.uid())
      )
    )
  );

-- Keep the existing public attendee view privacy filters intact.
CREATE OR REPLACE VIEW public.public_event_attendees AS
SELECT
  ep.id,
  ep.event_id,
  ep.user_id,
  ep.name,
  ep.status,
  ep.participation_type,
  ep.created_at,
  p.id AS profile_id,
  p.display_name AS profile_display_name,
  p.avatar_url AS profile_avatar_url,
  p.username AS profile_username
FROM public.event_participants ep
JOIN public.events e ON e.id = ep.event_id
LEFT JOIN public.profiles p ON p.id = ep.user_id
WHERE e.status = 'published'
  AND ep.status IN ('attending', 'registered', 'ticketed', 'attended')
  AND (
    COALESCE(ep.profile_visibility, p.attendance_visibility, 'public') = 'public'
    OR (
      COALESCE(ep.profile_visibility, p.attendance_visibility, 'public') = 'connections'
      AND auth.uid() IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.user_connections uc
        WHERE uc.user_id = auth.uid()
          AND uc.connected_user_id = ep.user_id
      )
    )
  )
  AND (
    auth.uid() IS NULL
    OR ep.user_id IS NULL
    OR NOT EXISTS (
      SELECT 1
      FROM public.profile_blocks pb
      WHERE (pb.blocker_id = auth.uid() AND pb.blocked_profile_id = ep.user_id)
         OR (pb.blocker_id = ep.user_id AND pb.blocked_profile_id = auth.uid())
    )
  );

REVOKE ALL ON TABLE public.public_event_attendees FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.public_event_attendees TO anon, authenticated;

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
  v_now timestamptz := timezone('utc'::text, now());
  v_window_start timestamptz;
  v_expires_at timestamptz;
  v_count integer;
BEGIN
  IF p_key IS NULL OR btrim(p_key) = '' OR length(p_key) > 256 THEN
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
