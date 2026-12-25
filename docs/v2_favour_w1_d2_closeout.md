# EventSocial V2 Week 1 Day 2: Favour Close-out

> **Phase:** Phase 0 - Stability and Audit (Week 1)
> **Owner:** Favour
> **Branch:** `feat/favour-v2-w1-d2-paid-event-gating`
> **Parent branch:** `feat/v2-w1-stability-audit`
> **Status:** Non-deferred Day 2 item confirmed; verification-dependent work deferred.

## 1. Scope and disposition

The Week 1 Day 2 assignment in `docs/v2_implementation_plan.md` contains three items:

| Item | Disposition | Reason |
| :-- | :-- | :-- |
| Gate paid-event creation and live-event edits for unverified organizers | Deferred | The repository has no organizer verification status on `profiles`, and the planned `organizer_verifications` schema is scheduled for Week 2. |
| Add verification-pending notice UI | Deferred | The UI has no authoritative verification state to read until the verification schema and status contract exist. |
| Confirm ticket-holder name field sourcing | Confirmed | The existing profile and attendance name-resolution paths were inspected and documented in the Day 1 audit. |

## 2. Ticket-holder name source confirmation

The Day 1 audit, `docs/v2_favour_w1_d1_paid_ui_audit.md` section 4, confirms:

- `profiles.full_name` is the preferred profile field for a checkout prefill.
- The existing name-resolution helper prefers `full_name`, then legacy `name`, auth metadata names, and finally `display_name`.
- `event_participants.name` is used by the existing RSVP/registration flow; it is not an immutable paid-ticket holder-name snapshot.

For V2 checkout, prefill from `profiles.full_name`, allow the attendee to confirm or edit the name, validate it server-side, and snapshot the confirmed value into the order item/ticket record. Do not treat `display_name` or the mutable RSVP name as the authoritative paid-ticket holder record.

**Day 2 outcome for this item: confirmed.** No additional application-code change is required for this source-confirmation task.

## 3. Verification-dependent work deferred

Sanaullah's direction was to wait for the scheduled implementation. Accordingly:

- Do not introduce a temporary verification field or pull the Week 2 verification schema forward.
- Do not add a frontend-only paid-event restriction. The eventual gate must be enforced server-side for both paid-event creation and live-event edits.
- Do not render a verification-pending notice until an authoritative verification status is available.

These items remain open and are not counted as completed. Revisit them after the scheduled organizer-verification schema and status contract land.

## 4. Changes and verification

- This close-out records the independent Day 2 name-source confirmation and the explicit deferrals.
- No application code, database schema, production data, feature flags, or deployment settings were changed.
- No automated tests were run; this is a documentation-only close-out.
