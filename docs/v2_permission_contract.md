# EventSocial V2: Event Permission Contract & Migration Diff Format

> **Phase**: Phase 0 - Stability and Audit (Week 1, Day 2)
> **Author**: Sanaullah (Tech Lead)
> **Status**: Approved contract (ready for Hardik Day 2 migration and Day 3 RLS hardening)
> **Reference**: [docs/v2_implementation_plan.md](v2_implementation_plan.md) (Section 8.4)
> **Code Contracts**: `src/types/permissions.ts`, `src/lib/auth/permissions.ts`

This document defines the canonical `public.role_permissions` data mapping, the `public.has_event_permission(p_event_id, p_permission)` database contract, and the required migration diff report format before enforcing role-based policies on `events`, `event_organizers`, `event_participants`, and V2 ticketing tables.

## 1. Migration Isolation Requirement

`public.organizer_role` currently contains `owner`, `organizer`, `manager`, and `moderator` (defined in `supabase/migrations/20261005195800_v1_phase0_tables.sql`).

PostgreSQL forbids using a newly added enum value in the same transaction as `ALTER TYPE ... ADD VALUE`. Ship two separate timestamp-ordered migration files:

1. **Migration 1 (enum only)**:
   ```sql
   ALTER TYPE public.organizer_role ADD VALUE IF NOT EXISTS 'check_in';
   ```
   Do not reference `'check_in'` anywhere else in Migration 1.
2. **Migration 2 (table, seed, helper, RLS)**:
   Create `public.role_permissions`, seed the 34 rows in Section 2, create `public.has_event_permission`, and run the diff report queries in Section 6 before switching policies.

## 2. `public.role_permissions` Schema and Seed Mapping

```sql
CREATE TABLE IF NOT EXISTS public.role_permissions (
  role public.organizer_role NOT NULL,
  permission text NOT NULL CHECK (btrim(permission) <> ''),
  scope text NOT NULL DEFAULT 'full'
    CHECK (scope IN ('full', 'limited', 'approve', 'ticket_holders_minimal')),
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY (role, permission)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_permission
  ON public.role_permissions (permission);

ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.role_permissions FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.role_permissions TO authenticated;

DROP POLICY IF EXISTS "Authenticated users can read role permissions"
  ON public.role_permissions;
CREATE POLICY "Authenticated users can read role permissions"
  ON public.role_permissions
  FOR SELECT
  TO authenticated
  USING (true);
```

Zero client `INSERT`, `UPDATE`, or `DELETE` policies are permitted on `public.role_permissions`. Mutations occur only via migrations or `service_role`.

### Atomic Permission Key Mapping (34 rows)

Scoped capabilities from Section 8.4 (`limited`, `approve`, `ticket_holders_minimal`) are modeled as distinct atomic permission keys so boolean RLS checks never silently over-grant access. Roles with full access also carry the narrower key so each policy checks exactly one key.

| Permission Key | Scope | owner | organizer | manager | moderator | check_in | admin (`is_platform_admin`) |
| :-- | :-- | :-: | :-: | :-: | :-: | :-: | :-: |
| `edit_event_settings` | `full` | yes | yes | no | no | no | yes |
| `edit_event_settings_limited` | `limited` | yes | yes | yes | no | no | yes |
| `configure_tickets` | `full` | yes | yes | no | no | no | yes |
| `view_financials` | `full` | yes | no | no | no | no | yes |
| `request_refund` | `full` | yes | no | no | no | no | yes |
| `approve_refund` | `approve` | yes | yes | no | no | no | yes |
| `view_participants` | `full` | yes | yes | yes | yes | no | yes |
| `view_ticket_holders_minimal` | `ticket_holders_minimal` | yes | yes | yes | yes | yes | yes |
| `export_participants` | `full` | yes | yes | no | no | no | yes |
| `send_announcements` | `full` | yes | yes | yes | no | no | yes |
| `moderate_campaigns` | `full` | yes | yes | yes | yes | no | yes |
| `check_in_tickets` | `full` | yes | yes | yes | no | yes | yes |
| `manage_staff` | `full` | yes | no | no | no | no | yes |

Row totals: `owner` (13), `organizer` (10), `manager` (6), `moderator` (3), `check_in` (2) = **34 rows**.

### Notes on Specific Capabilities

- **Refunds**: `request_refund` governs organizer-side refund initiation (`owner`, `admin`). Attendees submit refund requests on their own tickets via ticket ownership checks, not this matrix. `approve_refund` governs refund approval/rejection (`owner`, `organizer`, `admin`).
- **Limited settings**: `edit_event_settings_limited` allows non-financial, non-destructive edits (description, media, copy notes). It must never authorize changes to `participation_model`, currency, ticket prices, refund policy, or event cancellation.
- **`check_in` minimal projection**: `view_ticket_holders_minimal` grants access only to ticket verification fields (`holder_name`, `ticket_type_name`, `status`, `checked_in_at`). It must never expose email, phone, `registration_data`, order totals, payment references, or settlement data.
- **TypeScript drift note**: `src/types/dashboard.ts` currently declares `OrganizerRole = "owner" | "admin" | "member"`, which does not match the database enum `public.organizer_role` (`owner`, `organizer`, `manager`, `moderator`, plus `check_in`). New V2 code uses `EventOrganizerRole` from `src/types/permissions.ts`; aligning `src/types/dashboard.ts` is scheduled when dashboard role checks move to `has_event_permission`.

## 3. `public.has_event_permission` Contract

### Signature and Reference Behavior

```sql
CREATE OR REPLACE FUNCTION public.has_event_permission(
  p_event_id uuid,
  p_permission text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_creator_id uuid;
BEGIN
  IF v_uid IS NULL OR p_event_id IS NULL OR p_permission IS NULL OR btrim(p_permission) = '' THEN
    RETURN false;
  END IF;

  SELECT e.creator_id
    INTO v_creator_id
    FROM public.events e
   WHERE e.id = p_event_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_creator_id = v_uid THEN
    RETURN EXISTS (
      SELECT 1
        FROM public.role_permissions rp
       WHERE rp.role = 'owner'::public.organizer_role
         AND rp.permission = p_permission
    );
  END IF;

  IF public.is_platform_admin() THEN
    RETURN EXISTS (
      SELECT 1
        FROM public.role_permissions rp
       WHERE rp.permission = p_permission
    );
  END IF;

  RETURN EXISTS (
    SELECT 1
      FROM public.event_organizers eo
      JOIN public.role_permissions rp ON rp.role = eo.role
     WHERE eo.event_id = p_event_id
       AND eo.user_id = v_uid
       AND rp.permission = p_permission
  );
END;
$$;

REVOKE ALL ON FUNCTION public.has_event_permission(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_event_permission(uuid, text) TO authenticated, service_role;
```

### Security and Edge-Case Invariants

1. **Fail closed on nulls, blanks, and unknown permissions**: `NULL`, empty/whitespace strings, unknown permission strings, and missing `p_event_id` values always return `false`, including for platform admins and event creators.
2. **Exact key matching**: No trimming inside equality checks (`rp.permission = p_permission`), so trailing whitespace never accidentally matches a valid key.
3. **Creator continuity**: `events.creator_id` is always treated as effective `'owner'`, avoiding lockout if an `event_organizers` backfill row is missing or stale. Checking `v_creator_id = v_uid` before `public.is_platform_admin()` also avoids an extra `profiles` lookup for event owners.
4. **No caller-supplied `p_user_id`**: Never add a `p_user_id` parameter to `public.has_event_permission`, because any authenticated user could probe another user's permissions across events. If server-only background tasks need actor checks under `service_role`, define a separate function `public.internal_has_event_permission(p_user_id uuid, p_event_id uuid, p_permission text)` with `REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role;`.
5. **`TO authenticated` required on RLS policies**: Because execute is revoked from `anon`, every RLS policy calling `public.has_event_permission(...)` must specify `TO authenticated`. Omitting `TO authenticated` causes `permission denied for function has_event_permission` on anonymous queries.
6. **Recursion safety**: `SECURITY DEFINER` with `SET search_path = public` prevents RLS recursion when policies on `event_organizers` call `public.has_event_permission`.
7. **Status agnostic event check**: `has_event_permission` verifies the event exists without filtering on `events.status`, so authorized owners and staff can still manage draft setup, post-cancellation refunds, and exports.
8. **Index plan**: All lookups hit existing unique/primary keys (`events_pkey`, `event_organizers_event_user_unique`, `role_permissions_pkey`, `idx_role_permissions_permission`).

## 4. Policy Integration Mapping (Day 3 Handoff)

| Table / Action | Required Check | Notes |
| :-- | :-- | :-- |
| `event_organizers` SELECT (team view) | `user_id = (SELECT auth.uid()) OR public.has_event_permission(event_id, 'manage_staff')` | Replaces public `USING (true)` policy; public host cards read from restricted public view instead |
| `event_organizers` INSERT/UPDATE/DELETE | `public.has_event_permission(event_id, 'manage_staff')` | `owner` and platform admin only |
| `event_participants` SELECT (full roster) | `user_id = (SELECT auth.uid()) OR public.has_event_permission(event_id, 'view_participants')` | Excludes `check_in` from full participant PII |
| `event_participants` INSERT/UPDATE | Client writes blocked for `ticketed`, `attended`, and `ticket_holder` | Enforced server-side / `SECURITY DEFINER` only (Phase 0 Day 3) |
| `ticket_types` write (Phase A) | `public.has_event_permission(event_id, 'configure_tickets')` | Also requires verified organizer for paid sales |
| `orders` / `payment_transactions` / `payout_accounts` read (Phase A/C) | `public.has_event_permission(event_id, 'view_financials')` | Never accessible to `organizer`, `manager`, `moderator`, or `check_in` |
| `refunds` approve/reject (Phase C) | `public.has_event_permission(event_id, 'approve_refund')` | Server action enforces state machine and Paystack rules |
| `ticket_check_ins` execute (Phase C) | `public.has_event_permission(event_id, 'check_in_tickets')` | Uses minimal ticket verification projection |
| `event_announcements` send (Phase D) | `public.has_event_permission(event_id, 'send_announcements')` | Rate limited per event via `rate_limits` |
| `campaigns` moderation (Phase F) | `public.has_event_permission(event_id, 'moderate_campaigns')` | Preserves campaign/event independence |

## 5. V1 Baseline vs V2 Matrix Delta

In V1, two authorization layers diverged:
- **App layer (`src/services/organizer.service.ts`)**: `isUserEventOrganizer` checked only row existence in `event_organizers`, granting uniform dashboard access (`edit_event_settings`, `view_participants`, `export_participants`, `moderate_campaigns`) to every role.
- **SQL RLS layer**: `events` and `event_organizers` writes required `events.creator_id = auth.uid()`, while `event_participants` granted read/update/delete to any row in `event_organizers`.

Expected delta against the V1 uniform dashboard baseline (`buildRoleAccessDiffReport` in `src/lib/auth/permissions.ts`):

| Role | Unchanged V1 Capabilities | Shrunk V1 Capabilities | New V2 Capabilities |
| :-- | :-- | :-- | :-- |
| `owner` | `edit_event_settings`, `view_participants`, `export_participants`, `moderate_campaigns` | none | 9 |
| `organizer` | `edit_event_settings`, `view_participants`, `export_participants`, `moderate_campaigns` | none | 6 |
| `manager` | `view_participants`, `moderate_campaigns` | `edit_event_settings`, `export_participants` | 4 (`edit_event_settings_limited`, `view_ticket_holders_minimal`, `send_announcements`, `check_in_tickets`) |
| `moderator` | `view_participants`, `moderate_campaigns` | `edit_event_settings`, `export_participants` | 1 (`view_ticket_holders_minimal`) |
| `check_in` | none (new role) | none | 2 (`view_ticket_holders_minimal`, `check_in_tickets`) |

## 6. Migration Diff Report Format

Hardik attaches a completed diff report generated from a clean DB and a production-copy snapshot to the Day 2 PR description (or `docs/v2_role_access_diff_report.md`). Generate counts using read-only SQL and pass them to `buildRoleAccessDiffReport` / `formatRoleAccessDiffMarkdown` in `src/lib/auth/permissions.ts`.

### Required Report Sections

1. **Header Metadata**: environment (`local-clean`, `staging`, `prod-copy`), snapshot UTC timestamp, migration version timestamps, reviewer (`Sanaullah`).
2. **Data Integrity Anomaly Checks**:
   - Count of `events` whose `creator_id` has no row in `event_organizers`.
   - Count of `events` whose `creator_id` has a row in `event_organizers` with `role <> 'owner'`.
   - Count of `event_organizers` rows with roles not present in `role_permissions` (expected `0`).
3. **Summary by Role Table**: markdown output from `formatRoleAccessDiffMarkdown`.
4. **Impacted Rows With Shrunk Access**: count and anonymized event/role breakdown for `manager` and `moderator` rows losing full `edit_event_settings` or `export_participants`. Do not paste emails, names, or secrets into PR descriptions.
5. **Sign-off Checklist**:
   - Isolated `check_in` enum migration ran cleanly before `role_permissions` migration.
   - `role_permissions` contains exactly 34 rows matching `getRolePermissionSeedEntries()`.
   - Zero `owner` rows lose any existing V1 capability.
   - Staging down-script documented for reverting `role_permissions` and `has_event_permission`.

### Read-Only SQL Queries for Generating the Report

```sql
-- 1. Role distribution counts (feed into buildRoleAccessDiffReport)
SELECT eo.role::text AS role, count(*)::int AS row_count
FROM public.event_organizers eo
GROUP BY eo.role
ORDER BY eo.role;

-- 2. Creators missing from event_organizers
SELECT count(*)::int AS creators_missing_organizer_row
FROM public.events e
LEFT JOIN public.event_organizers eo
  ON eo.event_id = e.id AND eo.user_id = e.creator_id
WHERE e.creator_id IS NOT NULL
  AND eo.id IS NULL;

-- 3. Creators with non-owner role in event_organizers
SELECT count(*)::int AS creators_with_non_owner_role
FROM public.events e
JOIN public.event_organizers eo
  ON eo.event_id = e.id AND eo.user_id = e.creator_id
WHERE eo.role <> 'owner'::public.organizer_role;

-- 4. Verify seeded role_permissions row count matches contract (expect 34)
SELECT rp.role::text AS role, count(*)::int AS permission_count
FROM public.role_permissions rp
GROUP BY rp.role
ORDER BY rp.role;

-- 5. Verify no event_organizers role lacks role_permissions mapping (expect 0)
SELECT count(*)::int AS unmapped_organizer_rows
FROM public.event_organizers eo
WHERE NOT EXISTS (
  SELECT 1
  FROM public.role_permissions rp
  WHERE rp.role = eo.role
);
```

## 7. Day 2 PR Review Checklist (Sanaullah)

### Hardik (`feat/hardik-v2-w1-d2-role-matrix`)
- [ ] `ALTER TYPE public.organizer_role ADD VALUE IF NOT EXISTS 'check_in'` ships in its own migration file with no reference to `'check_in'` in that file.
- [ ] `role_permissions` has RLS enabled, `SELECT` granted to `authenticated` only, zero client write policies, and exactly 34 rows matching `getRolePermissionSeedEntries()`.
- [ ] `has_event_permission(uuid, text)` matches Section 3 fail-closed checks, `SET search_path = public`, `REVOKE ALL FROM PUBLIC, anon`, and exposes no `p_user_id` parameter.
- [ ] Diff report includes all 5 SQL checks from Section 6 and confirms zero shrunk capabilities for `owner`.

### Favour (`feat/favour-v2-w1-d2-paid-event-gating`)
- [ ] Paid event creation and live-event edits are gated behind organizer verification status (no client bypass assumption).
- [ ] Verification-pending notice UI follows existing light/dark tokens and mobile/desktop layouts.
- [ ] Ticket holder full name sourcing reuses `profiles.full_name` fallback conventions without exposing private profile fields.
- [ ] Zero `NEXT_PUBLIC_` payment secrets, zero unnecessary comments, and zero em dashes.
