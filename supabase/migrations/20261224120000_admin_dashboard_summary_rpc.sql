BEGIN;

CREATE OR REPLACE FUNCTION public.get_admin_dashboard_summary(
  p_months INTEGER DEFAULT 12
)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
WITH params AS (
  SELECT
    GREATEST(1, LEAST(COALESCE(p_months, 12), 24)) AS month_count,
    date_trunc('month', timezone('utc', now())) AS current_month
),
bounds AS (
  SELECT
    current_month - make_interval(months => month_count - 1) AS start_month,
    current_month + interval '1 month' AS end_month
  FROM params
),
months AS (
  SELECT generate_series(start_month, end_month - interval '1 month', interval '1 month') AS month_start
  FROM bounds
),
monthly_users AS (
  SELECT date_trunc('month', created_at AT TIME ZONE 'UTC') AS month_start, count(*)::integer AS total
  FROM public.profiles, bounds
  WHERE created_at >= (bounds.start_month AT TIME ZONE 'UTC')
    AND created_at < (bounds.end_month AT TIME ZONE 'UTC')
  GROUP BY 1
),
monthly_events AS (
  SELECT date_trunc('month', created_at AT TIME ZONE 'UTC') AS month_start, count(*)::integer AS total
  FROM public.events, bounds
  WHERE created_at >= (bounds.start_month AT TIME ZONE 'UTC')
    AND created_at < (bounds.end_month AT TIME ZONE 'UTC')
  GROUP BY 1
),
monthly_campaigns AS (
  SELECT date_trunc('month', created_at AT TIME ZONE 'UTC') AS month_start, count(*)::integer AS total
  FROM public.campaigns, bounds
  WHERE created_at >= (bounds.start_month AT TIME ZONE 'UTC')
    AND created_at < (bounds.end_month AT TIME ZONE 'UTC')
  GROUP BY 1
),
monthly_participants AS (
  SELECT date_trunc('month', created_at AT TIME ZONE 'UTC') AS month_start, count(*)::integer AS total
  FROM public.event_participants, bounds
  WHERE status IN ('attending', 'registered', 'ticketed', 'attended')
    AND created_at >= (bounds.start_month AT TIME ZONE 'UTC')
    AND created_at < (bounds.end_month AT TIME ZONE 'UTC')
  GROUP BY 1
),
status_totals AS (
  SELECT s.status::text AS status, count(e.id)::integer AS total
  FROM unnest(enum_range(NULL::public.event_status)) AS s(status)
  LEFT JOIN public.events e ON e.status = s.status
  GROUP BY s.status
),
monthly AS (
  SELECT
    m.month_start,
    COALESCE(u.total, 0) AS users,
    COALESCE(e.total, 0) AS events,
    COALESCE(c.total, 0) AS campaigns,
    COALESCE(p.total, 0) AS participants
  FROM months m
  LEFT JOIN monthly_users u ON u.month_start = m.month_start
  LEFT JOIN monthly_events e ON e.month_start = m.month_start
  LEFT JOIN monthly_campaigns c ON c.month_start = m.month_start
  LEFT JOIN monthly_participants p ON p.month_start = m.month_start
)
SELECT jsonb_build_object(
  'totals', jsonb_build_object(
    'users', (SELECT count(*)::integer FROM public.profiles),
    'events', (SELECT COALESCE(sum(total), 0)::integer FROM status_totals),
    'campaigns', (SELECT count(*)::integer FROM public.campaigns),
    'participants', (
      SELECT count(*)::integer
      FROM public.event_participants
      WHERE status IN ('attending', 'registered', 'ticketed', 'attended')
    )
  ),
  'statusCounts', COALESCE((SELECT jsonb_object_agg(status, total) FROM status_totals), '{}'::jsonb),
  'monthly', COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'key', to_char(month_start, 'YYYY-MM'),
        'users', users,
        'events', events,
        'campaigns', campaigns,
        'participants', participants
      ) ORDER BY month_start
    )
    FROM monthly
  ), '[]'::jsonb)
);
$$;

REVOKE ALL ON FUNCTION public.get_admin_dashboard_summary(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_summary(INTEGER) TO service_role;

COMMIT;
