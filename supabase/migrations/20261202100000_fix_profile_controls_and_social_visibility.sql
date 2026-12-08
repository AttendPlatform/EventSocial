-- Fix profile subscription triggers, digest conflict handling, and per-event visibility in social discovery RPCs.
BEGIN;

CREATE INDEX IF NOT EXISTS idx_profile_notification_subscriptions_profile_enabled
  ON public.profile_notification_subscriptions(profile_id)
  WHERE is_enabled = true;

CREATE INDEX IF NOT EXISTS idx_profile_blocks_blocked_blocker
  ON public.profile_blocks(blocked_profile_id, blocker_id);

DROP POLICY IF EXISTS "Users can subscribe to profiles" ON public.profile_notification_subscriptions;
CREATE POLICY "Users can subscribe to profiles"
  ON public.profile_notification_subscriptions FOR INSERT TO authenticated
  WITH CHECK (
    subscriber_id = (SELECT auth.uid())
    AND profile_id <> (SELECT auth.uid())
    AND NOT EXISTS (
      SELECT 1
      FROM public.profile_blocks pb
      WHERE (pb.blocker_id = (SELECT auth.uid()) AND pb.blocked_profile_id = profile_notification_subscriptions.profile_id)
         OR (pb.blocker_id = profile_notification_subscriptions.profile_id AND pb.blocked_profile_id = (SELECT auth.uid()))
    )
  );

CREATE OR REPLACE FUNCTION public.dispatch_profile_update_notification(
  p_user_id UUID,
  p_profile_id UUID,
  p_profile_name TEXT,
  p_type TEXT,
  p_title TEXT,
  p_message TEXT,
  p_action_url TEXT,
  p_event_id UUID DEFAULT NULL,
  p_campaign_id UUID DEFAULT NULL,
  p_dedupe_key TEXT DEFAULT NULL,
  p_delivery_mode TEXT DEFAULT 'prioritized',
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_allow_social BOOLEAN := true;
  v_is_blocked BOOLEAN := false;
  v_dedupe_key TEXT;
  v_action_label TEXT;
  v_meta JSONB := COALESCE(p_metadata, '{}'::jsonb);
BEGIN
  IF p_user_id IS NULL OR p_profile_id IS NULL OR p_user_id = p_profile_id THEN
    RETURN;
  END IF;

  SELECT COALESCE(p.allow_social_notifications, true)
  INTO v_allow_social
  FROM public.profiles p
  WHERE p.id = p_user_id;

  IF NOT COALESCE(v_allow_social, true) THEN
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.profile_blocks pb
    WHERE (pb.blocker_id = p_user_id AND pb.blocked_profile_id = p_profile_id)
       OR (pb.blocker_id = p_profile_id AND pb.blocked_profile_id = p_user_id)
  )
  INTO v_is_blocked;

  IF v_is_blocked THEN
    RETURN;
  END IF;

  IF p_delivery_mode = 'highlights' THEN
    v_dedupe_key := 'profile-digest:' || p_profile_id::text || ':' || p_user_id::text || ':' || to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD');

    PERFORM public.create_notification_for_user(
      p_user_id := p_user_id,
      p_type := 'profile_activity_digest',
      p_category := 'social',
      p_title := 'Daily profile highlights',
      p_message := p_profile_name || ' shared new activity. Visit their profile to catch up.',
      p_action_url := '/profile/' || p_profile_id::text,
      p_action_label := 'View profile',
      p_event_id := NULL,
      p_campaign_id := NULL,
      p_metadata := v_meta || jsonb_build_object(
        'profile_id', p_profile_id,
        'source_type', p_type,
        'presentation_format', 'social',
        'scheduled_for', (date_trunc('day', now() AT TIME ZONE 'UTC') + interval '1 day')::timestamptz::text
      ),
      p_dedupe_key := v_dedupe_key,
      p_priority := 'low'
    );
  ELSE
    v_action_label := CASE
      WHEN p_type IN ('profile_new_event', 'profile_event_updated', 'profile_event_attended') THEN 'View event'
      WHEN p_type = 'profile_campaign_joined' THEN 'View campaign'
      ELSE 'View profile'
    END;

    PERFORM public.create_notification_for_user(
      p_user_id := p_user_id,
      p_type := p_type,
      p_category := 'social',
      p_title := p_title,
      p_message := p_message,
      p_action_url := p_action_url,
      p_action_label := v_action_label,
      p_event_id := p_event_id,
      p_campaign_id := p_campaign_id,
      p_metadata := v_meta || jsonb_build_object('presentation_format', 'social'),
      p_dedupe_key := p_dedupe_key,
      p_priority := 'normal'
    );
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_profile_subscribers_of_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_profile_name TEXT;
  v_notification_type TEXT;
  v_notification_title TEXT;
  v_notification_message TEXT;
  v_dedupe_key TEXT;
BEGIN
  IF NEW.status <> 'published' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
    AND OLD.status IS NOT DISTINCT FROM NEW.status
    AND OLD.title IS NOT DISTINCT FROM NEW.title
    AND OLD.online_url IS NOT DISTINCT FROM NEW.online_url
    AND OLD.start_at IS NOT DISTINCT FROM NEW.start_at
    AND OLD.end_at IS NOT DISTINCT FROM NEW.end_at
    AND OLD.city IS NOT DISTINCT FROM NEW.city
    AND OLD.state IS NOT DISTINCT FROM NEW.state
    AND OLD.venue_name IS NOT DISTINCT FROM NEW.venue_name
    AND OLD.participation_config IS NOT DISTINCT FROM NEW.participation_config
    AND OLD.participation_model IS NOT DISTINCT FROM NEW.participation_model THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(trim(display_name), ''), NULLIF(trim(full_name), ''), NULLIF(trim(name), ''), 'A profile member')
    INTO v_profile_name
    FROM public.profiles
    WHERE id = NEW.creator_id;

  IF v_profile_name IS NOT NULL THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status THEN
      v_notification_type := 'profile_new_event';
      v_notification_title := 'New event from a profile you are subscribed to';
      v_notification_message := COALESCE(NEW.title, 'A new event') || ' has been published.';
      v_dedupe_key := 'profile-event:' || NEW.id::text;
    ELSE
      v_notification_type := 'profile_event_updated';
      v_notification_title := 'Event details updated';
      v_notification_message := COALESCE(NEW.title, 'An event') || ' has updated event details.';
      v_dedupe_key := 'profile-event-update:' || NEW.id::text || ':' || txid_current()::text;
    END IF;

    PERFORM public.dispatch_profile_update_notification(
      subscription.subscriber_id,
      NEW.creator_id,
      v_profile_name,
      v_notification_type,
      v_notification_title,
      v_notification_message,
      '/events/' || NEW.id::text,
      NEW.id,
      NULL,
      v_dedupe_key || ':' || subscription.subscriber_id::text,
      subscription.delivery_mode,
      jsonb_build_object('profile_id', NEW.creator_id)
    )
    FROM public.profile_notification_subscriptions subscription
    WHERE subscription.profile_id = NEW.creator_id
      AND subscription.subscriber_id <> NEW.creator_id
      AND subscription.is_enabled = true
      AND subscription.new_events = true;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_profile_subscribers_of_campaign()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_profile_name TEXT;
  v_event_creator UUID;
  v_event_title TEXT;
  v_event_status TEXT;
  v_default_visibility TEXT;
  v_effective_visibility TEXT;
BEGIN
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) AND NEW.event_id IS NOT NULL THEN
    SELECT creator_id, title, status::text
      INTO v_event_creator, v_event_title, v_event_status
      FROM public.events
      WHERE id = NEW.event_id;

    IF v_event_status IS DISTINCT FROM 'published' THEN
      RETURN NEW;
    END IF;

    SELECT COALESCE(NULLIF(trim(display_name), ''), NULLIF(trim(full_name), ''), NULLIF(trim(name), ''), 'A profile member'), attendance_visibility
      INTO v_profile_name, v_default_visibility
      FROM public.profiles
      WHERE id = NEW.creator_id;

    v_effective_visibility := COALESCE(NEW.profile_visibility, v_default_visibility, 'public');

    IF v_profile_name IS NOT NULL
      AND v_event_creator IS DISTINCT FROM NEW.creator_id
      AND v_effective_visibility IN ('public', 'connections') THEN
      PERFORM public.dispatch_profile_update_notification(
        subscription.subscriber_id,
        NEW.creator_id,
        v_profile_name,
        'profile_campaign_joined',
        'A new campaign participation',
        v_profile_name || ' created a flyer for ' || COALESCE(v_event_title, 'an event') || '.',
        '/campaign/' || NEW.slug,
        NULL,
        NEW.id,
        'profile-campaign:' || NEW.id::text || ':' || subscription.subscriber_id::text,
        subscription.delivery_mode,
        jsonb_build_object('profile_id', NEW.creator_id, 'campaign_id', NEW.id)
      )
      FROM public.profile_notification_subscriptions subscription
      WHERE subscription.profile_id = NEW.creator_id
        AND subscription.subscriber_id <> NEW.creator_id
        AND subscription.is_enabled = true
        AND subscription.campaigns_joined = true
        AND (
          v_effective_visibility = 'public'
          OR EXISTS (
            SELECT 1
            FROM public.user_connections uc
            WHERE uc.user_id = subscription.subscriber_id
              AND uc.connected_user_id = NEW.creator_id
          )
        );
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_profile_subscribers_of_attendance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_profile_name TEXT;
  v_default_visibility TEXT;
  v_effective_visibility TEXT;
  v_event_title TEXT;
BEGIN
  IF NEW.user_id IS NULL
    OR NEW.status NOT IN ('attending', 'registered', 'ticketed', 'attended')
    OR (TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status AND OLD.profile_visibility IS NOT DISTINCT FROM NEW.profile_visibility) THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(trim(display_name), ''), NULLIF(trim(full_name), ''), NULLIF(trim(name), ''), 'A profile member'), attendance_visibility
    INTO v_profile_name, v_default_visibility
    FROM public.profiles
    WHERE id = NEW.user_id;

  SELECT title INTO v_event_title
    FROM public.events
    WHERE id = NEW.event_id AND status = 'published';

  v_effective_visibility := COALESCE(NEW.profile_visibility, v_default_visibility, 'public');

  IF v_profile_name IS NOT NULL
    AND v_event_title IS NOT NULL
    AND v_effective_visibility IN ('public', 'connections') THEN
    PERFORM public.dispatch_profile_update_notification(
      subscription.subscriber_id,
      NEW.user_id,
      v_profile_name,
      'profile_event_attended',
      'A profile you are subscribed to is attending an event',
      v_profile_name || ' is attending ' || v_event_title || '.',
      '/events/' || NEW.event_id::text,
      NEW.event_id,
      NULL,
      'profile-attendance:' || NEW.id::text || ':' || subscription.subscriber_id::text,
      subscription.delivery_mode,
      jsonb_build_object('profile_id', NEW.user_id, 'event_id', NEW.event_id)
    )
    FROM public.profile_notification_subscriptions subscription
    WHERE subscription.profile_id = NEW.user_id
      AND subscription.subscriber_id <> NEW.user_id
      AND subscription.is_enabled = true
      AND subscription.events_attended = true
      AND (
        v_effective_visibility = 'public'
        OR EXISTS (
          SELECT 1
          FROM public.user_connections uc
          WHERE uc.user_id = subscription.subscriber_id
            AND uc.connected_user_id = NEW.user_id
        )
      );
  END IF;

  RETURN NEW;
END;
$function$;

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
      WHERE pb.blocker_id = auth.uid()
        AND pb.blocked_profile_id = ep.user_id
    )
  );

GRANT SELECT ON public.public_event_attendees TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_social_attendance_for_events(
  p_event_ids UUID[]
)
RETURNS TABLE (
  event_id UUID,
  user_id UUID,
  display_name TEXT,
  username TEXT,
  avatar_url TEXT,
  source TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_allow_recs BOOLEAN := true;
  v_capped_ids UUID[];
BEGIN
  IF v_user_id IS NULL OR p_event_ids IS NULL OR COALESCE(array_length(p_event_ids, 1), 0) = 0 THEN
    RETURN;
  END IF;

  SELECT COALESCE(p.allow_social_recommendations, true)
  INTO v_allow_recs
  FROM public.profiles p
  WHERE p.id = v_user_id;

  IF NOT COALESCE(v_allow_recs, true) THEN
    RETURN;
  END IF;

  v_capped_ids := p_event_ids[1:100];

  RETURN QUERY
  SELECT DISTINCT
    ep.event_id,
    uc.connected_user_id AS user_id,
    p.display_name,
    p.username,
    p.avatar_url,
    uc.source
  FROM public.user_connections uc
  JOIN public.profiles p ON p.id = uc.connected_user_id
  JOIN public.event_participants ep ON ep.user_id = uc.connected_user_id
  JOIN public.events e ON e.id = ep.event_id
  WHERE uc.user_id = v_user_id
    AND ep.event_id = ANY(v_capped_ids)
    AND e.status = 'published'
    AND ep.status IN ('attending', 'registered', 'ticketed', 'attended')
    AND COALESCE(ep.profile_visibility, p.attendance_visibility, 'public') IN ('public', 'connections')
    AND NOT EXISTS (
      SELECT 1
      FROM public.profile_blocks pb
      WHERE (pb.blocker_id = v_user_id AND pb.blocked_profile_id = uc.connected_user_id)
         OR (pb.blocker_id = uc.connected_user_id AND pb.blocked_profile_id = v_user_id)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_social_attendance_for_events(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_social_attendance_for_events(UUID[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_friend_attending_notification_recipients(
  p_event_id UUID
)
RETURNS TABLE (
  recipient_user_id UUID,
  actor_display_name TEXT,
  event_title TEXT,
  event_cover_image TEXT,
  event_start_at TIMESTAMPTZ,
  event_city TEXT,
  event_venue_name TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_actor_visibility TEXT;
  v_event_visibility TEXT;
  v_actor_name TEXT;
  v_trigger_value JSONB;
  v_social_enabled BOOLEAN := true;
  v_friend_enabled BOOLEAN := true;
  v_min_threshold INT := 1;
  v_event RECORD;
BEGIN
  IF v_actor_id IS NULL OR p_event_id IS NULL THEN
    RETURN;
  END IF;

  SELECT
    COALESCE(p.attendance_visibility, 'public'),
    COALESCE(NULLIF(trim(p.display_name), ''), NULLIF(trim(p.username), ''), 'Someone you know')
  INTO v_actor_visibility, v_actor_name
  FROM public.profiles p
  WHERE p.id = v_actor_id;

  SELECT ep.profile_visibility
  INTO v_event_visibility
  FROM public.event_participants ep
  WHERE ep.event_id = p_event_id
    AND ep.user_id = v_actor_id
  LIMIT 1;

  IF v_actor_visibility IS NULL OR COALESCE(v_event_visibility, v_actor_visibility, 'public') = 'private' THEN
    RETURN;
  END IF;

  SELECT ans.value
  INTO v_trigger_value
  FROM public.admin_notification_settings ans
  WHERE ans.key = 'social_triggers'
  LIMIT 1;

  IF v_trigger_value IS NOT NULL THEN
    v_social_enabled := COALESCE((v_trigger_value->>'enabled')::boolean, true);
    v_friend_enabled := COALESCE((v_trigger_value->>'friend_attending_enabled')::boolean, true);
    IF COALESCE(v_trigger_value->>'min_mutual_threshold', '') ~ '^\d+$' THEN
      v_min_threshold := GREATEST((v_trigger_value->>'min_mutual_threshold')::int, 1);
    END IF;
  END IF;

  IF NOT v_social_enabled OR NOT v_friend_enabled THEN
    RETURN;
  END IF;

  SELECT e.id, e.title, e.cover_image, e.start_at, e.city, e.venue_name, e.status
  INTO v_event
  FROM public.events e
  WHERE e.id = p_event_id
    AND e.status = 'published'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    uc.user_id AS recipient_user_id,
    v_actor_name AS actor_display_name,
    v_event.title AS event_title,
    v_event.cover_image AS event_cover_image,
    v_event.start_at AS event_start_at,
    v_event.city AS event_city,
    v_event.venue_name AS event_venue_name
  FROM public.user_connections uc
  JOIN public.profiles rp ON rp.id = uc.user_id
  LEFT JOIN public.notification_preferences np ON np.user_id = uc.user_id
  WHERE uc.connected_user_id = v_actor_id
    AND uc.user_id <> v_actor_id
    AND COALESCE(rp.allow_social_notifications, true) = true
    AND COALESCE(np.social_notifications_enabled, true) = true
    AND NOT EXISTS (
      SELECT 1
      FROM public.profile_blocks pb
      WHERE (pb.blocker_id = uc.user_id AND pb.blocked_profile_id = v_actor_id)
         OR (pb.blocker_id = v_actor_id AND pb.blocked_profile_id = uc.user_id)
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.event_participants ep_self
      WHERE ep_self.event_id = p_event_id
        AND ep_self.user_id = uc.user_id
        AND ep_self.status IN ('attending', 'registered', 'ticketed', 'attended')
    )
    AND (
      v_min_threshold <= 1
      OR (
        SELECT COUNT(DISTINCT uc2.connected_user_id)
        FROM public.user_connections uc2
        JOIN public.event_participants ep2 ON ep2.user_id = uc2.connected_user_id
        JOIN public.profiles fp2 ON fp2.id = uc2.connected_user_id
        WHERE uc2.user_id = uc.user_id
          AND ep2.event_id = p_event_id
          AND ep2.status IN ('attending', 'registered', 'ticketed', 'attended')
          AND COALESCE(ep2.profile_visibility, fp2.attendance_visibility, 'public') IN ('public', 'connections')
          AND NOT EXISTS (
            SELECT 1
            FROM public.profile_blocks pb2
            WHERE (pb2.blocker_id = uc.user_id AND pb2.blocked_profile_id = uc2.connected_user_id)
               OR (pb2.blocker_id = uc2.connected_user_id AND pb2.blocked_profile_id = uc.user_id)
          )
      ) >= v_min_threshold
    )
  ORDER BY uc.created_at DESC
  LIMIT 100;
END;
$$;

REVOKE ALL ON FUNCTION public.get_friend_attending_notification_recipients(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_friend_attending_notification_recipients(UUID) TO authenticated;

COMMIT;
