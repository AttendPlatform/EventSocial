# EventSocial V2: Postgres `rate_limits` Security Contract

> **Phase**: Phase 0 - Stability and Audit (Week 1, Day 3)
> **Author**: Sanaullah (Tech Lead)
> **Status**: Approved contract (ready for Hardik Day 3 migration)
> **Reference**: [docs/v2_implementation_plan.md](v2_implementation_plan.md) (Sections 2.3, 8.1, 8.2, 11)

Serverless instances cannot share in-memory counters. This document defines the Postgres-backed `public.rate_limits` table, the atomic `public.consume_rate_limit` RPC contract, key naming/privacy rules, action quotas, and Day 3 PR review checklists for Hardik and Favour.

## 1. Table Schema and Privileges

```sql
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
```

No client-facing `SELECT`, `INSERT`, `UPDATE`, or `DELETE` policies are allowed on `public.rate_limits`. Direct table access is denied to `PUBLIC`, `anon`, and `authenticated` (matching `public.contact_sync_attempts` in `supabase/migrations/20261129100000_social_discovery_rpcs.sql`).

## 2. Atomic RPC Contract: `public.consume_rate_limit`

```sql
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
```

### Security and Edge-Case Invariants

1. **Server-only execution**: Execute is revoked from `PUBLIC`, `anon`, and `authenticated`. If clients could invoke `consume_rate_limit` with arbitrary `p_key`, attackers could exhaust another user's or event's quota. Call it strictly from server-side `service_role` clients or inside dedicated `SECURITY DEFINER` RPCs that construct `p_key` from `auth.uid()` and validated IDs.
2. **Saturating counter**: `LEAST(rl.request_count + 1, p_max_requests + 1)` prevents integer overflow and unbounded counter writes under flood traffic while preserving exact counts up to `p_max_requests` in a single atomic statement.
3. **Window-collision prevention**: Always embed the window duration in `p_key` (see Section 3) so two rules sharing an action name with different windows never collide on aligned epoch timestamps.
4. **Fail closed on security-critical paths**: If the RPC errors or times out on authentication, checkout initialization, or backup-code verification, reject the request rather than bypassing the limit.
5. **No raw IP storage**: Never put raw client IPs, emails, phone numbers, or backup codes inside `p_key`. Hash normalized client IPs with HMAC-SHA256 using a server-only pepper before building the key.
6. **Fixed-window trade-off**: Epoch-aligned fixed windows allow up to `2 * max_requests` across a boundary edge. High-risk brute-force paths (backup code verification) pair a longer failure window with temporary lockout.
7. **Cleanup and retention**: Scheduled maintenance deletes expired rows in batches using `DELETE FROM public.rate_limits WHERE expires_at < timezone('utc'::text, now())`, backed by `idx_rate_limits_expires_at`.

## 3. Key Namespacing Convention

Format: `<domain>:<action>:<scope>:<actor_id>:<window_seconds>s`

- Domain and action are lowercase snake_case constants owned by server code.
- `actor_id` is a user UUID, event UUID, or server-peppered HMAC-SHA256 hex digest of a normalized IP (never client-supplied free text).
- Total key length must stay at or below 256 characters.

### Planned V2 Action Quotas

| Domain / Action | Key Pattern | Window | Max | Notes |
| :-- | :-- | --: | --: | :-- |
| Checkout init (user) | `checkout:init:user:<user_id>:60s` | 60s | 10 | Plus max active reservations per user |
| Checkout init (event+user) | `checkout:init:event:<event_id>:<user_id>:60s` | 60s | 5 | Stops rapid double-submit races |
| Checkout init (IP) | `checkout:init:ip:<ip_hmac>:60s` | 60s | 30 | Mitigates card-testing bursts |
| Backup code fail (staff+event) | `checkin:backup_fail:staff:<event_id>:<staff_id>:900s` | 900s | 10 | Log every failure; apply temp lockout |
| Backup code fail (IP) | `checkin:backup_fail:ip:<ip_hmac>:900s` | 900s | 20 | Stops distributed guessing |
| Organizer announcements | `comms:announcement:event:<event_id>:3600s` | 3600s | 5 | Enforced per event |
| External CSV import | `external:import:event:<event_id>:3600s` | 3600s | 10 | Paired with file size and row caps |

## 4. Day 3 PR Review Checklist (Sanaullah)

### Hardik (`feat/hardik-v2-w1-d3-rls-hardening`)
- [ ] Public `event_organizers` `USING (true)` policy replaced with a restricted host-card public view; staff/role rows visible only to `user_id = auth.uid()` or `has_event_permission(event_id, 'manage_staff')`.
- [ ] Every RLS policy calling `has_event_permission(...)` specifies `TO authenticated`.
- [ ] Client INSERT/UPDATE paths on `event_participants` block `status IN ('ticketed', 'attended')` and `participation_type = 'ticket_holder'`.
- [ ] `public_event_attendees` respects profile privacy controls and excludes hidden/external attendees where applicable.
- [ ] `public.rate_limits` and `public.consume_rate_limit` match Sections 1 and 2 (`REVOKE ALL FROM PUBLIC, anon, authenticated`, `GRANT EXECUTE ... TO service_role`, saturating counter, `idx_rate_limits_expires_at`).

### Favour (`feat/favour-v2-w1-d3-host-view-flags`)
- [ ] Public host card reads use the new restricted public view with zero direct `event_organizers` queries on public pages.
- [ ] V2 payments and USD eligibility feature flags default safely to disabled until D1 confirmation and release-gate checks pass.
- [ ] Zero `NEXT_PUBLIC_` payment secrets, zero unnecessary comments, and zero em dashes.
