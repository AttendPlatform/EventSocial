# EventSocial V2 Week 1 Day 1: Hardik RLS and Migration Audit

> Phase: Phase 0 - Stability and Audit
> Owner: Hardik
> Branch: `feat/hardik-v2-w1-phase0-rls`
> Baseline: `main` at `08ac211`
> Status: Audit and Phase 0 RLS implementation complete; local database reset pending container availability

## 1. Scope

This audit covers the Week 1 Day 1 Hardik assignment:

1. Audit migration history for `event_organizers` and `event_participants`.
2. Confirm the public `event_organizers` RLS exposure.
3. Audit `organizer_role` enum constraints and role-agnostic checks.
4. Audit authenticated and anonymous INSERT, UPDATE, and DELETE write paths for protected ticket states.
5. Record the migration and security implications for Week 1 Day 2 and Day 3.

## 2. Migration History Findings

The relevant migrations are applied in this order:

1. `20260922202204_remote_schema.sql`
2. `20261005195800_v1_phase0_tables.sql`
3. `20261006171600_v1_phase0_attendance_schema.sql`
4. `20261008154000_v1_phase0_data_integrity.sql`
5. `20261014020000_attendee_privacy_reconciliation.sql`
6. `20261028120000_secure_event_participants.sql`
7. `20261028162857_remote.sql`
8. Later notification and social-discovery migrations, ending with `20261204100000_harden_profile_notification_dispatch_and_blocking.sql`

The migration chain evolved the participant model more than once. Later migrations remove or replace earlier policies, views, and grants. The final database state, not the initial migration alone, must be tested.

## 3. Public `event_organizers` Exposure

Confirmed in `supabase/migrations/20261005195800_v1_phase0_tables.sql`:

- RLS is enabled on `public.event_organizers`.
- The policy `Public can view event organizers` uses `FOR SELECT USING (true)`.
- The policy is not role- or event-team-scoped.
- It exposes organizer `user_id` and `role` to public readers.

Application public queries also load organizer rows through `src/services/organizer.service.ts` and event queries, but RLS policy exposure exists independently of the application layer.

Required follow-up:

- Replace the public policy with a restricted host-card view or function.
- Expose only public host fields such as profile identity and display role.
- Keep staff and role rows restricted to the event owner or authorized event team.
- Enforce team read and management checks with `has_event_permission` in Week 1 Day 3 and later migrations.

## 4. Organizer Role and Access Findings

Confirmed role enum values in `20261005195800_v1_phase0_tables.sql`:

- `owner`
- `organizer`
- `manager`
- `moderator`

The enum does not contain `check_in`.

Confirmed role-agnostic application logic:

- `src/services/organizer.service.ts` implements `isUserEventOrganizer` by checking the event creator or any row in `event_organizers` for the user.
- The check does not inspect `event_organizers.role`.
- The check therefore grants uniform V1 access to owner, organizer, manager, moderator, or a future role unless the application separately adds checks.

Required follow-up:

- Add `check_in` in a migration containing only `ALTER TYPE` for the enum value.
- Add `role_permissions` and `has_event_permission` in a subsequent migration.
- Replace `row exists` authorization checks with permission-key checks for V2 operations.

## 5. `event_participants` INSERT Audit

### Authenticated users

The current migration chain includes:

- `20261006171600_v1_phase0_attendance_schema.sql`
- `20261028120000_secure_event_participants.sql`
- `20261028162857_remote.sql`

The active authenticated INSERT policy is intended to require:

- `user_id = auth.uid()`
- The event to be published

It does not constrain:

- `participation_type IN ('attendee', 'registrant')`
- `status NOT IN ('ticketed', 'attended')`

This allows a direct Supabase client with an authenticated session to attempt protected values unless a later policy or database trigger rejects them. No existing database constraint in the audited chain converts the enum values to server-only values.

### Anonymous users

The anonymous guest INSERT policy in `20261028120000_secure_event_participants.sql` restricts:

- `user_id` to null
- `status` to `attending` or `registered`
- `participation_type` to `attendee` or `registrant`
- The event to published and free

Anonymous guest writes are therefore more tightly scoped than authenticated writes.

### Application path

The application server action in `src/app/actions/attendance.ts` accepts only `registrant` for registration submission.

The RSVP service in `src/services/attendance.service.ts`:

- Accepts only `attendee` or `registrant`.
- Rejects direct `ticket_holder` participation values.
- Rejects overwriting existing `ticket_holder`, `ticketed`, or `attended` rows.
- Preserves cancel and ordinary RSVP behavior.

This is useful defense in depth but does not replace database RLS. A forged or alternate direct client path could still reach the table if the active INSERT policy accepts the payload.

## 6. `event_participants` UPDATE Audit

The UPDATE policy in `20261006171600_v1_phase0_attendance_schema.sql` allows:

- The row owner to update their own row.
- The event creator to update participant rows.
- Any member in `event_organizers` to update participant rows.

The policy's `USING` and `WITH CHECK` clauses do not constrain:

- `participation_type = 'ticket_holder'`
- `status = 'ticketed'`
- `status = 'attended'`

This means application-level guards are not the database authority.

The application currently adds its own protection by checking existing rows and filtering updates with `neq` clauses. That protection can be bypassed if an alternate direct update reaches Supabase with a privileged role or an alternate client path.

Required follow-up:

- Revoke or replace broad authenticated UPDATE access.
- Enforce ordinary RSVP and registration update fields only.
- Reserve `ticketed`, `attended`, and `ticket_holder` changes for service-role or `SECURITY DEFINER` server functions.
- Reassess organizer UPDATE access by permission key and event role.

## 7. DELETE Audit

The DELETE policy in `20261006171600_v1_phase0_attendance_schema.sql` allows:

- The row owner to delete their own participation.
- The event creator to delete participation.
- Any member in `event_organizers` to delete participation.

V2 must verify that direct cancellation does not delete paid-ticket holder history or convert a ticket into an ordinary cancelled RSVP. V2 should keep ticket and refund history through server-side state transitions instead of unrestricted DELETE.

The existing `cancelEventAttendance` application path updates the row to `cancelled`, and the protected-state check prevents ordinary paths from overwriting ticket rows. Database policy should also distinguish ticket-holder deletion and cancellation.

## 8. Public Attendee View Audit

The latest inspected view definition in `20261204100000_harden_profile_notification_dispatch_and_blocking.sql`:

- Reads only published events.
- Includes `attending`, `registered`, `ticketed`, and `attended` statuses.
- Applies profile and per-participant attendance visibility.
- Applies connection-only visibility.
- Excludes bidirectional profile blocks.
- Grants `SELECT` to `anon` and `authenticated`.

Current exposures:

- `participant id`
- `event_id`
- `user_id`
- Participant name
- Status and participation type
- Profile id, display name, avatar, and username

Positive controls:

- Private registration data is not projected.
- Private attendance is excluded where the visibility rules are effective.
- Public `event_participants` table access is removed or minimized by later migrations.

Remaining decisions:

- Confirm whether `ticketed` and `attended` rows should appear in social proof.
- Minimize `user_id` if the UI does not require the internal UUID.
- Exclude external-import records when the V2 external-import schema is introduced.
- Confirm public registration approval semantics for `registered` rows.
- Preserve visibility and blocking filters during V2 view rewrites.

## 9. Migration Risks

### Enum migration

PostgreSQL forbids using a newly added enum value in the same transaction as `ALTER TYPE`. The `check_in` value must ship in a separate migration before role-policy migrations reference it.

### Policy replacement

Existing policies may remain in production until explicitly dropped. A migration must drop both legacy and reconciled policy names so stale broad policies do not survive after a role matrix migration.

### Additive rollout

Phase 0 migrations should remain additive and forward-only in production. Before replacing V1 access behavior:

- Generate a role-access diff report.
- Confirm creator continuity.
- Confirm existing owner, organizer, manager, and moderator effective access.
- Document any intentional access shrinkage.

### Existing paid ticket risk

Before V2 production ticket states are active, direct authenticated INSERT and UPDATE paths remain capable of setting or modifying enum values outside application guards. This is a P0 security blocker for V2 paid ticketing and must be hardened before checkout tables ship.

## 10. Read-Only Verification Queries

These queries should be run against local and production-copy databases before and after the Day 3 RLS migration:

```sql
SELECT policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('event_organizers', 'event_participants')
ORDER BY tablename, policyname;

SELECT grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name = 'event_participants'
ORDER BY grantee, privilege_type;

SELECT grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name = 'event_organizers'
ORDER BY grantee, privilege_type;

SELECT enumlabel
FROM pg_enum
JOIN pg_type ON pg_enum.enumtypid = pg_type.oid
WHERE typname = 'organizer_role'
ORDER BY enumsortorder;

SELECT pg_get_viewdef('public.public_event_attendees'::regclass, true);

SELECT count(*) AS duplicate_active_participants
FROM (
  SELECT event_id, user_id
  FROM public.event_participants
  WHERE user_id IS NOT NULL
    AND status <> 'cancelled'
  GROUP BY event_id, user_id
  HAVING count(*) > 1
) duplicates;
```

## 11. Day 1 Conclusion

Repository findings confirm the existing security gaps identified in `docs/v2_phase0_audit.md`:

- `event_organizers` is publicly readable.
- `organizer_role` lacks `check_in`.
- Authorization is role-agnostic in application code and several RLS policies.
- Authenticated INSERT and UPDATE policies on `event_participants` do not prohibit protected ticket states.
- Application guards exist, but database RLS is not yet a substitute.
- The public attendee view includes ticketed and attended participation, requiring a product confirmation and privacy-preserving rewrite.

No application code or database migration was changed in Day 1. The next work must be:

1. Day 2: isolated `check_in` enum migration, `role_permissions`, `has_event_permission`, and access diff report.
2. Day 3: restricted organizer view and role-aware RLS, plus protected `event_participants` INSERT and UPDATE paths.
3. Before paid checkout development is enabled, verify the database rejects direct `ticket_holder`, `ticketed`, and `attended` writes while approved server-side paths remain functional.
