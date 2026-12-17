# EventSocial V2: Event Participation, Payments & Ticketing Implementation Plan

> **Project**: EventSocial (formerly Attend)
> **Baseline**: latest `main` (V1 complete, Next.js 16.3.3, Supabase)
> **Owner**: Sanaullah, Tech Lead
> **Priority**: V1 stability, payment integration, ticketing, organizer operations, analytics and quality
> **Status**: Draft for architecture approval

Next.js in this repository has breaking changes. Before writing route handlers, server actions or proxy code, read the relevant guide in `node_modules/next/dist/docs/`.

---

## 1. Objective

Turn the Attend action into a full participation flow. Depending on the event's participation model a user can RSVP, register, buy a ticket, receive confirmation, access the ticket, receive updates and check in. Organizers can manage participants, track registrations and sales, communicate with their audience, verify entry and read performance data.

V2 extends the V1 architecture. It does not replace `event_participants`, `event_organizers`, the notification engine or the organizer dashboard.

## 2. Review of the Original Brief: Problems and Resolutions

The original brief was reviewed against the repository and against payment, concurrency and security failure modes. Each finding below is resolved in this plan.

### 2.1 Document inconsistencies

| # | Problem | Resolution |
| :-- | :-- | :-- |
| 1 | Phase naming drifts. The Phase 0 section ends with "Phase A acceptance", the Phase A section ends with "Phase B acceptance", and sprints use a different grouping again. | Single numbering in section 12: Phase 0 to Phase F, each with its own acceptance block, mapped to sprints. |
| 2 | "Currently, attending an event should mean more than..." mixes present and desired state. | Reworded as a V2 objective. |
| 3 | The 20% reserve is mentioned in section 9 but never defined elsewhere. | Removed. The decisions table states there is no EventSocial reserve, and refund funding risk is handled explicitly in section 9. |
| 4 | Acceptance tests (section 14) and per-phase acceptance lists overlap and differ. | One acceptance block per phase plus a single release gate in section 14. |

### 2.2 Product and financial gaps

| # | Problem | Risk | Resolution |
| :-- | :-- | :-- | :-- |
| 5 | The 2% platform fee and the processing fee are described but the formulas are not. When the attendee bears processing fees, the charge must be grossed up, and Paystack's fee has a percentage, a flat component and a cap. | Organizer proceeds or EventSocial revenue is off by small amounts on every sale. | Section 6 defines the exact formulas, integer math, rounding policy, and requires a fee-model configuration table so rates are data, not constants. |
| 6 | Paystack fee schedule, subaccount `bearer` semantics, `transaction_charge` and USD eligibility are assumed. | Wrong settlement split. | Sprint 1 gate: written Paystack confirmation of fees, split mode, settlement window and USD support before any money code ships. Fee logic stays behind a `PaymentProvider` interface. |
| 7 | "No reserve" plus "refunds processed through Paystack" conflicts when the organizer has already been settled. | Refunds fail or EventSocial silently funds them. | Section 9 defines refund eligibility against provider balance, a `refund_pending_funds` state, and an explicit rule that EventSocial never covers refunds from its own money without a decision from the product owner. |
| 8 | It is not stated whether the 2% platform fee is refunded on a refund. | Reconciliation disputes. | Open decision D3. Default in plan: platform fee refunded proportionally, processing fee not refunded. Stored per refund row so either choice is reversible. |
| 9 | VAT or other tax on platform fees is not mentioned. | Compliance. | Open decision D4. Schema carries a `tax_minor` column defaulting to 0. |
| 10 | Mixed currencies inside one order, and event currency changes after sales. | Wrong amounts. | One currency per event, fixed once any order exists. One currency per order. |
| 11 | Ticket price or quantity edited after sales begin. | Disputes. | Order items snapshot name, unit price, currency and fee parameters at checkout. Price and currency of a ticket type are locked once it has paid or reserved orders. |
| 12 | Switching an event's `participation_model` after participants exist (for example free to paid). | Orphaned RSVPs, invalid state. | Model change is blocked once participants or orders exist, except through an explicit migration action that keeps existing records as legacy RSVPs. |
| 13 | Late payment after reservation expiry is called out but not defined. | Oversold events or lost customer money. | Section 7.4 defines it: re-check inventory, issue if available, otherwise auto-refund and notify. |
| 14 | No per-user purchase limits or abuse controls. | Card testing, inventory hoarding. | Max quantity per order, max active reservations per user, rate limits on checkout initialization. |
| 15 | Ticket status "Pending payment" is suggested. | An unpaid row that looks like a ticket can be scanned or leaked. | Tickets exist only after verified payment. Pending purchases are order items plus an inventory reservation, never tickets. |
| 16 | Cancelling an event with many paid tickets. | Hundreds of refunds in one request. | Queue-based bulk refund job with per-order retry and status. |
| 17 | External ticketing is "independent" but not defined for analytics and for the `ticket_holder` participation type. | Confirmed ticket counts inflated. | Outbound clicks go to their own table. Only imports or verified webhooks create external ticket holders, flagged `source = external`, excluded from revenue and inventory metrics. |
| 18 | NGN launch with USD "eligible" transactions. | Unsupported flows live in production. | USD is behind a feature flag and a per-organizer eligibility flag. |

### 2.3 Security and permission gaps found in the repository

| # | Finding | Resolution |
| :-- | :-- | :-- |
| 19 | The RLS policy "Public can view event organizers" on `event_organizers` exposes every organizer's user id and role publicly. | Phase 0 replaces it with a public view that returns only what the host card needs. Staff and role rows become visible only to the event team. |
| 20 | `organizer_role` has `owner`, `organizer`, `manager`, `moderator`. There is no check-in staff role, and policies grant any row in `event_organizers` the same access. | Add a `check_in` value and a permission matrix (section 8). Policies call a helper `has_event_permission(event_id, permission)` instead of testing row existence. `ALTER TYPE ... ADD VALUE` cannot be used in the same transaction as its first use, so it ships in its own migration. |
| 21 | `ticketed` and `attended` already exist as participant statuses and `ticket_holder` as a participation type. A client-writable path to these would let users self-grant tickets. | Phase 0 audits INSERT and UPDATE policies on `event_participants`. Only server-side code (service role or `SECURITY DEFINER` functions) may set `ticketed`, `attended` or `participation_type = 'ticket_holder'`. |
| 22 | The public attendee view includes participants with status `ticketed` and `attended`. | Respect profile privacy controls and exclude external imports and hidden attendees. |
| 23 | Rate limiting is required in several places but the app is serverless. In-memory counters do not work across instances. | Postgres-backed rate limit function keyed by actor and action. |
| 24 | Webhook handling details are missing. | Section 7.3 specifies raw body, HMAC SHA-512, constant-time compare, persisted event log and replay safety. |
| 25 | QR and backup code storage is unspecified. | Store only hashes. Show the plaintext token once to the owner through an authenticated screen. Section 8.2. |
| 26 | The "Full Name" requirement for tickets assumes a field exists on profiles. | Phase 0 confirms the profile fields. Ticket holder name is snapshotted on the ticket at issuance so later profile edits do not alter issued tickets. |
| 27 | Personal data in CSV exports and imports. | Export is permission gated, audit logged, and excludes payment references. Imports validate size, encoding and formula injection (`=`, `+`, `-`, `@` prefixes escaped on export). |

### 2.4 Delivery risks

| # | Problem | Resolution |
| :-- | :-- | :-- |
| 28 | Six sprints put payments, wallet, check-in, comms, imports and analytics in a linear chain gated by an external Paystack approval. | Paystack account work starts on day one, in parallel with Phase 0. Payment code ships behind a feature flag and runs against Paystack test mode until approval lands. |
| 29 | Sprint 5 mixes communications with external imports. | Kept together for capacity, but each has its own PR and acceptance block. |
| 30 | No rollback plan for money migrations. | Migrations are additive and forward only in production. Rollback is a feature flag switch plus a documented down script for staging. |
