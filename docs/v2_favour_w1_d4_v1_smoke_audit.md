# EventSocial V2 Week 1 Day 4: Favour V1 Smoke-Test Audit

> Developer: Favour
> Branch: `feat/favour-v2-w1-d4-v1-smoke`
> Parent: `feat/v2-w1-stability-audit`
> Status: Partially completed; live smoke testing and database security verification are blocked.

## Assignment

- Smoke-test V1 event creation, RSVP, registration, campaign generation, and organizer dashboard flows.
- Verify that the UI exposes zero client-writable ticket-status paths.

## Source-Level Review Completed

This is a repository source review only. It is not evidence that the live journeys pass.

| Flow | Source reviewed | Source-level finding | Runtime status |
| --- | --- | --- | --- |
| Event creation | `src/app/create/page.tsx`, `src/services/events.service.ts` | The create page validates the form and calls the server-side `createEvent` service. The service inserts the event and creator's owner relationship. | Not smoke-tested |
| RSVP | `src/components/events/EventPrimaryAction.tsx`, `src/components/events/EventAttendanceProvider.tsx`, `src/app/actions/attendance.ts`, `src/services/attendance.service.ts` | The UI calls the server action. The RSVP service writes the ordinary attendee type and derives the attending status. | Not smoke-tested |
| Registration | `src/components/events/RegistrationModal.tsx`, `src/app/actions/attendance.ts`, `src/services/attendance.service.ts` | The modal submits the registrant type. The server action now rejects any other participation type at runtime, and the service type excludes ticket-holder writes. | Not smoke-tested |
| Campaign generation | `src/components/campaigns/campaign-builder.tsx` | Campaign creation writes a draft campaign and template through the campaign tables and campaign asset storage. The reviewed flow does not write event attendance or ticket status. | Not smoke-tested |
| Organizer dashboard | `src/app/dashboard/events/[id]/page.tsx`, `src/app/actions/organizer.ts`, `src/services/organizer.service.ts` | The page requires an authenticated user and organizer access before loading dashboard data. The reviewed event-edit action repeats authentication and organizer-access checks. | Not smoke-tested |

## Change Made

- Added a runtime allowlist to `submitRegistrationAction`. It only accepts `registrant`; a forged `ticket_holder` value is rejected.
- Narrowed `rsvpEvent`'s accepted participation type to `attendee` or `registrant`.
- This closes the Server Action route that could otherwise accept a client-supplied `ticket_holder` participation type.

## Security Blocker: Database RLS

The current migration policies still do not enforce the V2 ticket-state restriction:

- `20261028120000_secure_event_participants.sql` allows authenticated inserts when the row belongs to the authenticated user and the event is published, but does not constrain `status` or `participation_type`.
- `20261006171600_v1_phase0_attendance_schema.sql` allows the user's own row or an organizer row to be updated without constraining the new `status` or `participation_type`.

The Phase 0 audit already records this gap. Hardik's scheduled Day 3 RLS hardening is not present on the weekly parent branch. The Server Action guard does not replace database RLS. Therefore, I cannot certify zero client-writable ticket paths until the database policy is hardened and verified.

## Runtime Smoke-Test Blocker

The GitHub repository connection permits source inspection and branch commits, but this session has no usable local repository runtime. A direct Git clone attempt failed because the environment could not resolve `github.com`. No staging Supabase environment, test credentials, or seeded test events are available here.

The following remain unverified:
- Create and publish a V1 event, including cover upload.
- RSVP and cancel RSVP with an authenticated test user.
- Submit registration and verify the saved participant record.
- Generate a campaign and verify its campaign/template records and uploaded asset.
- Open the organizer dashboard as an owner, verify its tabs and data, and confirm a non-organizer is denied.
- Exercise the relevant flows at runtime after the RLS hardening is applied.

## Verification Results

- Source review: completed for the files listed above.
- Server Action guard: committed, but not executed locally.
- TypeScript: not run.
- ESLint: not run.
- Existing milestone suite: not run.
- Production build: not run.
- Live browser smoke tests: not run.
- Database RLS tests: not run.

## Required Follow-Up

1. Integrate Hardik's `event_participants` RLS hardening and verify authenticated INSERT/UPDATE attempts for `ticketed`, `attended`, and `ticket_holder` are rejected, while approved server-side paths remain functional.
2. Provide a runnable checkout plus staging Supabase environment variables, test accounts, and disposable test events.
3. Run the six runtime checks above, record evidence, then mark Day 4 complete only after they pass.
