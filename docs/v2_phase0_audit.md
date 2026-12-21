# EventSocial V2 Phase 0: Pre-Phase Audit Note

> **Phase**: Phase 0 - Stability and Audit (Week 1)
> **Parent Branch**: `feat/v2-w1-stability-audit`
> **Date**: 2026-12-21
> **Author**: Sanaullah (Tech Lead)
> **Status**: Published (Day 1 deliverable complete)
> **Reference**: [docs/v2_implementation_plan.md](v2_implementation_plan.md)

This note fulfills the pre-phase publishing requirement in Section 12.6 of the V2 plan before Phase A implementation starts. Every item below reflects the current state of `main` inspected on 2026-12-21.

## 1. Existing Files and Database Objects

### Database migrations and schemas
- `supabase/migrations/20261005195800_v1_phase0_tables.sql`: defines `participation_model` (`free`, `registration`, `paid`, `external`), `organizer_role` (`owner`, `organizer`, `manager`, `moderator`), and `event_organizers` table with RLS.
- `supabase/migrations/20261006171600_v1_phase0_attendance_schema.sql`: defines `event_participation_type` (`attendee`, `registrant`, `ticket_holder`), `event_attendance_status` (`attending`, `registered`, `ticketed`, `cancelled`, `attended`), and UPDATE/DELETE policies on `event_participants`.
- `supabase/migrations/20261028120000_secure_event_participants.sql`: tightens public SELECT on `event_participants`, sets guest/authenticated INSERT policies, and updates `public_event_attendees`.
- `supabase/migrations/20261204100000_harden_profile_notification_dispatch_and_blocking.sql`: latest `public_event_attendees` view definition with `SELECT` granted to `anon` and `authenticated`.
- `supabase/migrations/20261214100000_handle_new_user_profile_names.sql`: populates `profiles.full_name` and `profiles.display_name` from auth metadata.

### Application files
- `src/services/organizer.service.ts`: organizer access check (`isUserEventOrganizer`) and dashboard queries (`event_organizers`).
- `src/services/events.service.ts`: event lifecycle and organizer lookups (`event_organizers`).
- `src/services/attendance.service.ts`: RSVP/registration participation and profile name lookups.
- `src/services/notifications.service.ts`, `src/lib/notifications/engine.ts`, `src/lib/notifications/scheduler.ts`: notification delivery and scheduling pipeline.
- `src/app/dashboard/events/[id]/page.tsx`: existing organizer event dashboard route.
- `src/lib/utils/profile-names.ts`: name fallback helper (`full_name`, `display_name`, metadata).
- `src/env.ts` and `.env.example`: environment variable schema and example config.
