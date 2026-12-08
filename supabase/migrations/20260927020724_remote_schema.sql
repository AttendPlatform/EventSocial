BEGIN;

CREATE OR REPLACE FUNCTION public.record_notification_event(
  p_event_type text,
  p_event_id uuid DEFAULT NULL,
  p_campaign_id uuid DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb,
  p_dedupe_key text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
declare
  v_notification_event_id uuid;
  v_owner_id uuid;
  v_event_id uuid;
  v_campaign_title text;
  v_notification_dedupe text;
  v_action_url text;
begin

  if p_campaign_id is not null then
    select
      creator_id,
      event_id,
      title
    into
      v_owner_id,
      v_event_id,
      v_campaign_title
    from public.campaigns
    where id = p_campaign_id
    limit 1;
  end if;

  if p_campaign_id is not null
     and v_event_id is not null then
    v_action_url :=
      '/events/' ||
      v_event_id::text ||
      '/campaigns/' ||
      p_campaign_id::text ||
      '/analytics';
  end if;

  insert into public.notification_events (
    user_id,
    event_type,
    event_id,
    campaign_id,
    metadata,
    dedupe_key
  )
  values (
    v_owner_id,
    p_event_type,
    p_event_id,
    p_campaign_id,
    coalesce(p_metadata, '{}'::jsonb),
    p_dedupe_key
  )
  returning id
  into v_notification_event_id;

  if p_event_type = 'generate'
     and v_owner_id is not null then

    v_notification_dedupe :=
      coalesce(
        p_dedupe_key,
        'campaign-generation:' ||
        p_campaign_id::text ||
        ':' ||
        v_notification_event_id::text
      );

    perform public.process_smart_notification(
      v_owner_id,
      'campaign_generation',
      'campaign',
      'Someone created a DP',
      'Someone just created a DP from "' ||
      coalesce(v_campaign_title, 'your campaign') ||
      '".',
      v_action_url,
      'View analytics',
      p_event_id,
      p_campaign_id,
      coalesce(p_metadata, '{}'::jsonb),
      v_notification_dedupe,
      'normal'
    );

  end if;

  if p_event_type = 'download'
     and v_owner_id is not null then

    v_notification_dedupe :=
      coalesce(
        p_dedupe_key,
        'campaign-download:' ||
        p_campaign_id::text ||
        ':' ||
        v_notification_event_id::text
      );

    perform public.process_smart_notification(
      v_owner_id,
      'campaign_download',
      'campaign',
      'Your campaign got a download',
      'Someone downloaded a DP from "' ||
      coalesce(v_campaign_title, 'your campaign') ||
      '".',
      v_action_url,
      'View analytics',
      p_event_id,
      p_campaign_id,
      coalesce(p_metadata, '{}'::jsonb),
      v_notification_dedupe,
      'normal'
    );

  end if;

  if p_event_type = 'share'
     and v_owner_id is not null then

    v_notification_dedupe :=
      coalesce(
        p_dedupe_key,
        'campaign-share:' ||
        p_campaign_id::text ||
        ':' ||
        v_notification_event_id::text
      );

    perform public.process_smart_notification(
      v_owner_id,
      'campaign_share',
      'campaign',
      'Your campaign was shared',
      'Someone shared "' ||
      coalesce(v_campaign_title, 'your campaign') ||
      '".',
      v_action_url,
      'View analytics',
      p_event_id,
      p_campaign_id,
      coalesce(p_metadata, '{}'::jsonb),
      v_notification_dedupe,
      'normal'
    );

  end if;

  return v_notification_event_id;

end;
$function$;

COMMIT;
