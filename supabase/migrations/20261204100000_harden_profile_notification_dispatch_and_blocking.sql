BEGIN;

REVOKE ALL
  ON FUNCTION public.create_notification_for_user(
    UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, JSONB, TEXT, TEXT
  )
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE
  ON FUNCTION public.create_notification_for_user(
    UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, JSONB, TEXT, TEXT
  )
  TO service_role;

REVOKE ALL
  ON FUNCTION public.process_smart_notification(
    UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, JSONB, TEXT, TEXT
  )
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE
  ON FUNCTION public.process_smart_notification(
    UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, JSONB, TEXT, TEXT
  )
  TO service_role;

REVOKE ALL
  ON FUNCTION public.dispatch_profile_update_notification(
    UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, TEXT, TEXT, JSONB
  )
  FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL
  ON FUNCTION public.promote_scheduled_notifications()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE
  ON FUNCTION public.promote_scheduled_notifications()
  TO service_role;

ALTER FUNCTION public.increment_campaign_metric(UUID, TEXT)
  SET search_path = public;

CREATE OR REPLACE FUNCTION public.extract_notification_id_from_payload(p_payload TEXT)
RETURNS UUID
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_trimmed TEXT := NULLIF(btrim(p_payload), '');
  v_id_text TEXT;
BEGIN
  IF v_trimmed IS NULL THEN
    RETURN NULL;
  END IF;

  IF v_trimmed ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN v_trimmed::uuid;
  END IF;

  IF left(v_trimmed, 1) = '{' THEN
    v_id_text := NULLIF(btrim(v_trimmed::jsonb ->> 'id'), '');
    IF v_id_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RETURN v_id_text::uuid;
    END IF;
  END IF;

  RETURN NULL;
EXCEPTION
  WHEN OTHERS THEN
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.extract_notification_id_from_payload(TEXT)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.track_campaign_event(
  campaign_uuid UUID,
  visitor_uuid TEXT,
  event_name TEXT,
  traffic_source TEXT DEFAULT 'direct',
  share_network TEXT DEFAULT NULL,
  event_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  is_first_generation BOOLEAN := false;
  normalized_source TEXT;
  v_campaign public.campaigns%ROWTYPE;
  v_dedupe_key TEXT;
  v_notif_title TEXT;
  v_notif_message TEXT;
BEGIN
  SELECT *
  INTO v_campaign
  FROM public.campaigns c
  WHERE c.id = campaign_uuid
    AND c.status = 'published';

  IF NOT FOUND THEN
    RETURN;
  END IF;

  normalized_source :=
    CASE
      WHEN traffic_source IN (
        'discover',
        'whatsapp',
        'facebook',
        'x',
        'instagram',
        'telegram',
        'email',
        'direct',
        'other'
      )
      THEN traffic_source
      ELSE 'other'
    END;

  IF event_name = 'generate' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.campaign_analytics ca
      WHERE ca.campaign_id = campaign_uuid
        AND ca.visitor_id = visitor_uuid
        AND ca.event_type = 'generate'
    ) THEN
      is_first_generation := true;
    END IF;
  END IF;

  INSERT INTO public.campaign_analytics (
    campaign_id,
    visitor_id,
    event_type,
    source,
    share_platform,
    metadata
  )
  VALUES (
    campaign_uuid,
    visitor_uuid,
    event_name,
    normalized_source,
    share_network,
    COALESCE(event_metadata, '{}'::jsonb)
  );

  IF event_name = 'view' THEN
    UPDATE public.campaigns
    SET views = COALESCE(views, 0) + 1,
        updated_at = now()
    WHERE id = campaign_uuid;
  ELSIF event_name = 'generate' THEN
    UPDATE public.campaigns
    SET generations = COALESCE(generations, 0) + 1,
        participants = COALESCE(participants, 0)
          + CASE WHEN is_first_generation THEN 1 ELSE 0 END,
        updated_at = now()
    WHERE id = campaign_uuid;
  ELSIF event_name = 'download' THEN
    UPDATE public.campaigns
    SET downloads = COALESCE(downloads, 0) + 1,
        updated_at = now()
    WHERE id = campaign_uuid;
  ELSIF event_name = 'share' THEN
    UPDATE public.campaigns
    SET shares = COALESCE(shares, 0) + 1,
        updated_at = now()
    WHERE id = campaign_uuid;
  END IF;

  IF event_name IN ('generate', 'download', 'share')
     AND v_campaign.creator_id IS NOT NULL THEN

    v_dedupe_key :=
      'campaign:' ||
      event_name ||
      ':' ||
      campaign_uuid::text ||
      ':' ||
      COALESCE(visitor_uuid, 'anonymous') ||
      ':' ||
      to_char(now(), 'YYYY-MM-DD-HH24');

    SELECT
      CASE event_name
        WHEN 'generate' THEN 'New DP generated'
        WHEN 'download' THEN 'Your campaign got a download'
        WHEN 'share' THEN 'Your campaign was shared'
      END,
      CASE event_name
        WHEN 'generate' THEN 'Someone just generated a personalized DP from your campaign.'
        WHEN 'download' THEN 'Someone downloaded a generated DP from your campaign.'
        WHEN 'share' THEN 'Someone shared a generated DP from your campaign.'
      END
    INTO v_notif_title, v_notif_message;

    PERFORM public.create_notification_for_user(
      v_campaign.creator_id,
      'campaign_activity',
      'campaign',
      v_notif_title,
      v_notif_message,
      '/events/' || v_campaign.event_id::text || '/campaigns',
      'View campaign',
      v_campaign.event_id,
      v_campaign.id,
      jsonb_build_object(
        'campaign_id', v_campaign.id,
        'campaign_title', v_campaign.title,
        'visitor_id', visitor_uuid,
        'event_type', event_name
      ),
      v_dedupe_key,
      'normal'
    );
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.track_campaign_event(
  p_campaign_id UUID,
  p_event_type TEXT,
  p_visitor_id TEXT DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_campaign public.campaigns%ROWTYPE;
  v_notification_payload TEXT := NULL;
  v_notification_id UUID := NULL;
  v_dedupe_key TEXT;
  v_notif_title TEXT;
  v_notif_message TEXT;
BEGIN
  SELECT *
  INTO v_campaign
  FROM public.campaigns
  WHERE id = p_campaign_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Campaign not found';
  END IF;

  INSERT INTO public.notification_events (
    user_id,
    event_type,
    event_id,
    campaign_id,
    metadata,
    dedupe_key
  )
  VALUES (
    v_campaign.creator_id,
    p_event_type,
    v_campaign.event_id,
    p_campaign_id,
    COALESCE(p_metadata, '{}'::jsonb),
    CASE
      WHEN p_visitor_id IS NOT NULL
      THEN p_event_type || ':' || p_campaign_id::text || ':' || p_visitor_id
      ELSE NULL
    END
  );

  CASE p_event_type
    WHEN 'view' THEN
      UPDATE public.campaigns
      SET views = COALESCE(views, 0) + 1,
          updated_at = now()
      WHERE id = p_campaign_id;
    WHEN 'generation' THEN
      UPDATE public.campaigns
      SET generations = COALESCE(generations, 0) + 1,
          participants = GREATEST(
            COALESCE(participants, 0),
            COALESCE(generations, 0) + 1
          ),
          updated_at = now()
      WHERE id = p_campaign_id;
    WHEN 'download' THEN
      UPDATE public.campaigns
      SET downloads = COALESCE(downloads, 0) + 1,
          updated_at = now()
      WHERE id = p_campaign_id;
    WHEN 'share' THEN
      UPDATE public.campaigns
      SET shares = COALESCE(shares, 0) + 1,
          updated_at = now()
      WHERE id = p_campaign_id;
    ELSE
      NULL;
  END CASE;

  v_dedupe_key :=
    'campaign_' ||
    p_event_type ||
    '_' ||
    p_campaign_id::text ||
    '_' ||
    COALESCE(
      to_char(now(), 'YYYY-MM-DD-HH24'),
      ''
    );

  IF p_event_type IN ('generation', 'download', 'share')
     AND v_campaign.creator_id IS NOT NULL THEN
    SELECT
      CASE p_event_type
        WHEN 'generation' THEN 'New DP generated'
        WHEN 'download' THEN 'Your campaign got a download'
        WHEN 'share' THEN 'Your campaign was shared'
      END,
      CASE p_event_type
        WHEN 'generation' THEN 'Someone just generated a personalized DP from your campaign.'
        WHEN 'download' THEN 'Someone downloaded a generated DP from your campaign.'
        WHEN 'share' THEN 'Someone shared a generated DP from your campaign.'
      END
    INTO v_notif_title, v_notif_message;

    v_notification_payload := public.create_notification_for_user(
      v_campaign.creator_id,
      'campaign_activity',
      'campaigns',
      v_notif_title,
      v_notif_message,
      '/events/' || v_campaign.event_id::text || '/campaigns',
      'View campaign',
      v_campaign.event_id,
      v_campaign.id,
      jsonb_build_object(
        'campaign_id', v_campaign.id,
        'campaign_title', v_campaign.title,
        'visitor_id', p_visitor_id
      ),
      v_dedupe_key,
      'normal'
    );

    v_notification_id := public.extract_notification_id_from_payload(v_notification_payload);
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'campaign_id', p_campaign_id,
    'event_type', p_event_type,
    'notification_id', v_notification_id
  );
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
      WHERE (pb.blocker_id = auth.uid() AND pb.blocked_profile_id = ep.user_id)
         OR (pb.blocker_id = ep.user_id AND pb.blocked_profile_id = auth.uid())
    )
  );

REVOKE ALL ON TABLE public.public_event_attendees FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.public_event_attendees TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.match_user_contacts(
  p_hmac_hashes TEXT[]
)
RETURNS TABLE (
  connected_user_id UUID,
  display_name TEXT,
  username TEXT,
  avatar_url TEXT,
  source TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_allow_discovery BOOLEAN := false;
  v_input_count INT := COALESCE(cardinality(p_hmac_hashes), 0);
  v_recent_attempts INT := 0;
  v_valid_hashes TEXT[];
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT COALESCE(p.allow_contact_discovery, false)
  INTO v_allow_discovery
  FROM public.profiles p
  WHERE p.id = v_user_id;

  IF NOT COALESCE(v_allow_discovery, false) THEN
    RAISE EXCEPTION 'Contact discovery opt-in is required before syncing contacts';
  END IF;

  IF v_input_count = 0 THEN
    RETURN;
  END IF;

  IF v_input_count > 500 THEN
    RAISE EXCEPTION 'Contact batch exceeds maximum limit of 500 identifiers';
  END IF;

  DELETE FROM public.contact_sync_attempts csa
  WHERE csa.user_id = v_user_id
    AND csa.created_at < (timezone('utc'::text, now()) - interval '24 hours');

  SELECT COUNT(*)
  INTO v_recent_attempts
  FROM public.contact_sync_attempts csa
  WHERE csa.user_id = v_user_id
    AND csa.created_at >= (timezone('utc'::text, now()) - interval '1 hour');

  IF v_recent_attempts >= 5 THEN
    RAISE EXCEPTION 'Contact sync rate limit exceeded. Please try again later.';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT lower(trim(h))), ARRAY[]::TEXT[])
  INTO v_valid_hashes
  FROM unnest(p_hmac_hashes) AS h
  WHERE h IS NOT NULL
    AND trim(h) ~ '^[0-9a-fA-F]{64}$';

  INSERT INTO public.contact_sync_attempts (user_id, hash_count)
  VALUES (v_user_id, COALESCE(array_length(v_valid_hashes, 1), 0));

  IF COALESCE(array_length(v_valid_hashes, 1), 0) = 0 THEN
    RETURN;
  END IF;

  WITH matched_users AS (
    SELECT DISTINCT uci.user_id AS target_user_id
    FROM public.user_contact_identifiers uci
    JOIN public.profiles p ON p.id = uci.user_id
    WHERE uci.identifier_hash = ANY(v_valid_hashes)
      AND uci.user_id <> v_user_id
      AND COALESCE(p.allow_contact_discovery, false) = true
  )
  INSERT INTO public.user_connections (user_id, connected_user_id, source)
  SELECT v_user_id, m.target_user_id, 'contact_match'
  FROM matched_users m
  ON CONFLICT ON CONSTRAINT uq_user_connection DO NOTHING;

  RETURN QUERY
  SELECT DISTINCT
    p.id AS connected_user_id,
    p.display_name,
    p.username,
    p.avatar_url,
    uc.source
  FROM public.user_contact_identifiers uci
  JOIN public.profiles p ON p.id = uci.user_id
  JOIN public.user_connections uc
    ON uc.user_id = v_user_id
   AND uc.connected_user_id = p.id
  WHERE uci.identifier_hash = ANY(v_valid_hashes)
    AND uci.user_id <> v_user_id
    AND COALESCE(p.allow_contact_discovery, false) = true;
END;
$$;

DO $verify$
BEGIN
  IF has_function_privilege(
    'public',
    'public.create_notification_for_user(uuid,text,text,text,text,text,text,uuid,uuid,jsonb,text,text)',
    'EXECUTE'
  ) OR has_function_privilege(
    'anon',
    'public.create_notification_for_user(uuid,text,text,text,text,text,text,uuid,uuid,jsonb,text,text)',
    'EXECUTE'
  ) OR has_function_privilege(
    'authenticated',
    'public.create_notification_for_user(uuid,text,text,text,text,text,text,uuid,uuid,jsonb,text,text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'create_notification_for_user remains callable by API roles';
  END IF;

  IF NOT has_function_privilege(
    'service_role',
    'public.create_notification_for_user(uuid,text,text,text,text,text,text,uuid,uuid,jsonb,text,text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'service_role cannot execute create_notification_for_user';
  END IF;

  IF has_function_privilege(
    'public',
    'public.process_smart_notification(uuid,text,text,text,text,text,text,uuid,uuid,jsonb,text,text)',
    'EXECUTE'
  ) OR has_function_privilege(
    'anon',
    'public.process_smart_notification(uuid,text,text,text,text,text,text,uuid,uuid,jsonb,text,text)',
    'EXECUTE'
  ) OR has_function_privilege(
    'authenticated',
    'public.process_smart_notification(uuid,text,text,text,text,text,text,uuid,uuid,jsonb,text,text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'process_smart_notification remains callable by API roles';
  END IF;

  IF NOT has_function_privilege(
    'service_role',
    'public.process_smart_notification(uuid,text,text,text,text,text,text,uuid,uuid,jsonb,text,text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'service_role cannot execute process_smart_notification';
  END IF;

  IF has_function_privilege(
    'public',
    'public.dispatch_profile_update_notification(uuid,uuid,text,text,text,text,text,uuid,uuid,text,text,jsonb)',
    'EXECUTE'
  ) OR has_function_privilege(
    'anon',
    'public.dispatch_profile_update_notification(uuid,uuid,text,text,text,text,text,uuid,uuid,text,text,jsonb)',
    'EXECUTE'
  ) OR has_function_privilege(
    'authenticated',
    'public.dispatch_profile_update_notification(uuid,uuid,text,text,text,text,text,uuid,uuid,text,text,jsonb)',
    'EXECUTE'
  ) OR has_function_privilege(
    'service_role',
    'public.dispatch_profile_update_notification(uuid,uuid,text,text,text,text,text,uuid,uuid,text,text,jsonb)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'dispatch_profile_update_notification remains callable via RPC';
  END IF;

  IF has_function_privilege(
    'public',
    'public.promote_scheduled_notifications()',
    'EXECUTE'
  ) OR has_function_privilege(
    'anon',
    'public.promote_scheduled_notifications()',
    'EXECUTE'
  ) OR has_function_privilege(
    'authenticated',
    'public.promote_scheduled_notifications()',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'promote_scheduled_notifications remains callable by API roles';
  END IF;

  IF NOT has_function_privilege(
    'service_role',
    'public.promote_scheduled_notifications()',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'service_role cannot execute promote_scheduled_notifications';
  END IF;

  IF has_function_privilege(
    'public',
    'public.extract_notification_id_from_payload(text)',
    'EXECUTE'
  ) OR has_function_privilege(
    'anon',
    'public.extract_notification_id_from_payload(text)',
    'EXECUTE'
  ) OR has_function_privilege(
    'authenticated',
    'public.extract_notification_id_from_payload(text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'extract_notification_id_from_payload remains callable by API roles';
  END IF;
END;
$verify$;

COMMIT;
