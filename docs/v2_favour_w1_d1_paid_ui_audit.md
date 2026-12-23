# EventSocial V2 Week 1 Day 1: Paid UI and Profile Audit

> **Phase:** Phase 0 - Stability and Audit (Week 1)
> **Owner:** Favour
> **Audit date:** 2026-12-23
> **Branch:** `feat/favour-v2-w1-d1-paid-ui-audit`
> **Parent branch:** `feat/v2-w1-stability-audit`
> **Baseline reviewed:** `main` at `35aaa357c5f7012cf14d768f23e6d56e83303e23`
> **Status:** Audit findings documented; implementation intentionally not started in Day 1 scope.

## 1. Scope

This audit covers the Week 1 Day 1 assignment in `docs/v2_implementation_plan.md`:

- Current paid-event behavior in `/create` and `/events/[id]`.
- Available profile fields and current name resolution for ticket holders.
- Public attendee view privacy exposure.

## 2. Paid-event creation: `/create`

### Existing behavior

- `src/app/create/page.tsx` uses `ParticipationModelSelector` on the Participation step.
- `src/components/events/ParticipationModelSelector.tsx` exposes a paid-event currency, ticket price, and optional total ticket capacity.
- The creation page defaults paid-event currency to NGN when no currency is supplied.
- `src/services/events.service.ts` validates that paid ticket price is greater than zero, currency is in `SUPPORTED_CURRENCIES`, and optional capacity is positive.
- `createEvent` persists the selected participation model and configuration in `events.participation_model` and `events.participation_config`, then inserts the creator as an `event_organizers` owner.

### Gaps

- The current paid UI is a single price and capacity configuration, not a V2 ticket-type configuration.
- The inspected create flow does not check organizer verification before allowing a paid participation model to be selected or submitted.
- The flow creates an event record with paid metadata but does not initialize an order, inventory reservation, payment transaction, or ticket.

## 3. Paid-event behavior: `/events/[id]`

### Existing behavior

- `src/app/events/[id]/page.tsx` loads `participation_model` and `participation_config`, resolves an external ticket URL, and passes these values to `EventPrimaryAction`.
- If a valid external URL is present, `src/components/events/EventPrimaryAction.tsx` renders a `Get tickets` link for paid events.
- If no external URL is present, the paid label is still `Get tickets`, but the action follows the generic attendance/login-intent path.
- For a signed-in user, the generic action calls `toggleAttendanceAction`, which is the RSVP path. There is no first-party paid checkout flow in this component.
- The page passes `userName` and `userEmail` props to `EventPrimaryAction`; the component does not currently destructure or use these props.

### Finding: paid CTA can behave like RSVP

A paid event without an external ticket URL can show `Get tickets` while invoking the generic RSVP action for a signed-in user. The logged-out intent is also `attend`, not a dedicated checkout intent. This is a functional mismatch and should be corrected as part of the later paid-checkout UI work, not patched in this audit-only task.

## 4. Ticket-holder full-name fields

### Available fields and current behavior

- `public.profiles` has `full_name`, `display_name`, legacy `name`, and `username`.
- Migration `20261214100000_handle_new_user_profile_names.sql` populates `full_name` from auth metadata `full_name` or `name`, and fills `display_name` using display name, full name, or email prefix fallbacks.
- `src/lib/utils/profile-names.ts` resolves an official name in this order: profile `full_name`, profile `name`, auth metadata `full_name`, auth metadata `name`, then `display_name`.
- `src/services/attendance.service.ts` uses `event_participants.name` as the attendance name. When no name is supplied, `rsvpEvent` reads `profiles.full_name`, `name`, and `display_name` and resolves a fallback through `getOfficialFullName`.

### Recommendation for V2 ticketing

Do not rely on `display_name` as the authoritative ticket-holder name. Collect and validate the attendee's full name in the checkout flow, then snapshot it into the order item/ticket record. The profile `full_name` can be a prefill suggestion, with an explicit attendee edit path. The existing `event_participants.name` field is used by RSVP/registration and is not a substitute for an immutable paid-order holder-name snapshot.

## 5. Public attendee view privacy

### Existing projection

The latest inspected definition is in `supabase/migrations/20261204100000_harden_profile_notification_dispatch_and_blocking.sql`. It exposes these columns through `public.public_event_attendees`:

- Participant identifiers: `id`, `event_id`, `user_id`.
- Public attendee details: `name`, `status`, `participation_type`, `created_at`.
- Profile details: `profile_id`, `profile_display_name`, `profile_avatar_url`, `profile_username`.

The view is granted to `anon` and `authenticated`. It filters to published events and statuses `attending`, `registered`, `ticketed`, and `attended`. It applies per-event `profile_visibility` with profile `attendance_visibility` as fallback, permits `connections` visibility only for authenticated connected viewers, and excludes rows when either side has blocked the other.

### Positive privacy controls

- `registration_data`, email, phone, order totals, payment references, and settlement fields are not projected by this view.
- Private attendance is excluded.
- Connection-only attendance is not shown to anonymous viewers.
- Block relationships are checked in the latest inspected view definition.

### Remaining exposure and questions

- The anonymous-readable view includes `user_id` and the participant-supplied `name`. The UI's `AvatarStack` selects `user_id`, `name`, profile display name, avatar URL, and username. Confirm that exposing the internal profile UUID is required; prefer a minimal public identifier if it is not.
- The view includes `ticketed` and `attended` rows, so paid ticket holders may appear in public social proof when their visibility is public. Confirm that this is intentional product behavior.
- The inspected view does not contain an explicit external-import/source exclusion predicate. Confirm that external ticket imports cannot be written into the public attendee source, or add an explicit source filter when that schema is introduced.
- The view includes `registered`; confirm that this status represents an approved/public registration and that pending or rejected registrations use statuses outside the public allow-list.

## 6. Day 1 outcome and handoff

No application code or database schema was changed in this Day 1 audit. The findings identify the implementation constraints for subsequent days:

1. Day 2 paid-event gating should be enforced beyond hiding a UI option. A server-side authorization check is required so unverified organizers cannot create or edit paid events through alternate client paths.
2. Day 2 should retain the distinction between a profile display name and an attendee's confirmed full name.
3. Day 3/Phase A checkout should use a dedicated paid checkout route/action, not the generic RSVP action, and should snapshot holder names on the server.
4. Public attendee-view changes should preserve the current privacy filters while minimizing identifiers and explicitly handling external attendance records.

## 7. Verification

- Reviewed the source files and migration definitions listed above on `main`.
- No automated tests were run because this deliverable is documentation-only and no application code was changed.
- No database migrations, production data, feature flags, or deployment settings were modified.
