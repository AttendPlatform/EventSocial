# EventSocial V2: Event Participation, Payments & Ticketing Implementation Plan

> **Project**: EventSocial (formerly Attend)
> **Baseline**: latest `main` (V1 complete, Next.js 16.3.3, Supabase)
> **Team**: Sanaullah (Tech Lead), Hardik (Backend, Payments & Reliability), Favour (Full-Stack UI & Operations)
> **Cadence**: 4 hours/day, 4 days/week per person (16 hours/week per person, 48 team hours/week)
> **Timeline**: 6 weeks (24 working days, Phases 0 through F)
> **Contribution Guide**: [CONTRIBUTING.md](../CONTRIBUTING.md)
> **PR Template**: [.github/pull_request_template.md](../.github/pull_request_template.md)
> **Priority**: V1 stability, payment integration, ticketing, organizer operations, analytics and quality
> **Status**: Phase 0 Active (Sanaullah Days 1-4 merged; Favour Days 1/2/4 close-outs merged; Hardik PRs & live smoke pending)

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
| 1 | Phase naming drifts. The Phase 0 section ends with "Phase A acceptance", the Phase A section ends with "Phase B acceptance", and sprints use a different grouping again. | Single numbering in section 12: Phase 0 to Phase F, each with its own acceptance block, mapped to weeks. |
| 2 | "Currently, attending an event should mean more than..." mixes present and desired state. | Reworded as a V2 objective. |
| 3 | The 20% reserve is mentioned in section 9 but never defined elsewhere. | Removed. The decisions table states there is no EventSocial reserve, and refund funding risk is handled explicitly in section 9. |
| 4 | Acceptance tests (section 14) and per-phase acceptance lists overlap and differ. | One acceptance block per phase plus a single release gate in section 14. |

### 2.2 Product and financial gaps

| # | Problem | Risk | Resolution |
| :-- | :-- | :-- | :-- |
| 5 | The 2% platform fee and the processing fee are described but the formulas are not. When the attendee bears processing fees, the charge must be grossed up, and Paystack's fee has a percentage, a flat component and a cap. | Organizer proceeds or EventSocial revenue is off by small amounts on every sale. | Section 6 defines the exact formulas, integer math, rounding policy, and requires a fee-model configuration table so rates are data, not constants. |
| 6 | Paystack fee schedule, subaccount `bearer` semantics, `transaction_charge` and USD eligibility are assumed. | Wrong settlement split. | Week 1 (Phase 0) gate: written Paystack confirmation of fees, split mode, settlement window and USD support before any money code ships. Fee logic stays behind a `PaymentProvider` interface. |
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
| 28 | Six weeks put payments, wallet, check-in, comms, imports and analytics in a linear chain gated by an external Paystack approval. | Paystack account work starts on day one, in parallel with Phase 0. Payment code ships behind a feature flag and runs against Paystack test mode until approval lands. |
| 29 | Week 5 mixes communications with external imports. | Kept together for capacity, but each has its own PR and acceptance block. |
| 30 | No rollback plan for money migrations. | Migrations are additive and forward only in production. Rollback is a feature flag switch plus a documented down script for staging. |

---

## 3. Product and Financial Decisions

| Area | Decision |
| :-- | :-- |
| EventSocial platform fee | 2% of the ticket subtotal per successful paid order, charged to the organizer's proceeds |
| Payment-processing fees | Borne by attendee or organizer according to the event's `fee_bearer` setting |
| Paid organizer verification | Mandatory before accepting payments |
| Payment provider | Paystack, behind a `PaymentProvider` interface |
| Payout model | Provider-managed settlement and split. No manual collection and forwarding by EventSocial |
| Payout target | Within 24 hours, subject to Paystack's approved settlement arrangement and cleared funds. Not guaranteed by split payments |
| Currency | NGN. USD only for eligible organizers behind a flag. EUR deferred |
| Reserve and escrow | None controlled by EventSocial |
| Free events | No EventSocial fee |
| External ticketing | Independent of internal checkout |

### Open decisions

Tracked in [docs/v2_paystack_inquiry_d1.md](v2_paystack_inquiry_d1.md).

| ID | Decision needed | Default used in this plan | Owner | Status |
| :-- | :-- | :-- | :-- | :-- |
| D1 | Paystack confirmation of subaccount split, fee bearer mapping, settlement window, refund mechanics and USD support | Blocks Phase B go-live, not development | Product owner (facilitated by Sanaullah) | In progress (checklist ready) |
| D2 | Whether the platform fee is waived on tickets priced at zero inside a paid event | Zero price tickets are free tickets, no fee, no payment | Product owner | Open (default active) |
| D3 | Platform fee on refund | Refunded proportionally | Product owner | Open (default active) |
| D4 | VAT treatment of the platform fee | `tax_minor` column exists, value 0 | Finance | Open (default active) |
| D5 | Who funds a refund when the organizer has already been settled and has insufficient balance | Refund stays `pending_funds`, organizer is notified, EventSocial does not fund it | Product owner | Open (default active) |
| D6 | Email provider for confirmations | In-app and push first, email behind a configured provider | Sanaullah (Tech Lead) | Open (default active) |
| D7 | Reservation hold time | 15 minutes | Product owner | Open (default active) |

## 4. Participation Models

Existing models are retained: `free`, `registration`, `paid`, `external` (enum `participation_model`). Online is a delivery format, not a model.

| Model | Creates | Participant status | Ticket |
| :-- | :-- | :-- | :-- |
| free | participant row, type `attendee` | `attending` | none |
| registration, auto approve | participant row, type `registrant` | `registered` | none |
| registration, manual approve | participant row, type `registrant` | `pending`, then `registered` or `rejected` | none |
| paid | order, order items, payment, tickets, participant row type `ticket_holder` | `ticketed` after verified payment | one per seat |
| external | outbound click record only | none | none |

Rules:

1. Every state change is performed server-side by a server action or `SECURITY DEFINER` function, never by a client write.
2. A unique partial index on `(event_id, user_id)` for active participant rows prevents duplicate active attendance. Cancelled rows are kept for history and do not count.
3. A paid purchase upserts the participant row to `ticket_holder` and `ticketed`. Refunding all of a user's tickets moves the row to `cancelled`. A partial refund leaves it `ticketed`.
4. Pending and rejected registrants never appear in public attendee counts, avatar stacks or the attendee audience.
5. Online access details (meeting link) are returned only by a server function that checks for a confirmed participant or a valid ticket. They are never part of the public event payload.
6. Campaign participation, saves and RSVP stay independent. No code path in V2 writes to one as a side effect of another.

## 5. Payment Architecture

### 5.1 Layering

```
UI -> server action / route handler -> payments service -> PaymentProvider (Paystack adapter)
                                              |
                                              v
                                   Postgres functions (reserve, finalize, refund)
```

- `src/lib/payments/provider.ts`: interface (`initialize`, `verify`, `refund`, `verifyWebhookSignature`).
- `src/lib/payments/paystack.ts`: adapter. Secret key read from server-only environment variables, never prefixed `NEXT_PUBLIC_`.
- `src/lib/payments/fees.ts`: pure fee calculator, fully unit tested.
- Money-changing state transitions live in Postgres functions so they are atomic and callable from both the webhook and the verify path.

### 5.2 Checkout flow

1. Client submits ticket type ids, quantities and attendee details. It sends no prices.
2. Server validates event state, sale window, organizer verification, per-order and per-user limits, and attendee fields.
3. `create_checkout_order` runs in one transaction: it locks the ticket type rows, checks remaining inventory (`quantity - sold - active reservations`), inserts the order (`pending`), the order items with price snapshots and the reservation with `expires_at`.
4. The server calls Paystack initialize with the order reference, amount, currency, subaccount, bearer and metadata containing the order id. The Paystack `reference` equals the order's unique payment reference.
5. The client is redirected to Paystack. The callback page only calls the server verify path and displays the result. It never marks anything paid.
6. Verify and webhook both call `finalize_paid_order(reference, provider_payload)`.

### 5.3 Idempotent retry

- A checkout idempotency key (client generated UUID stored on the order, unique per user and event) makes double clicks and refreshes return the same order.
- A user with an open `pending` order for the same event and items gets that order back, with its reservation extended once, instead of a second order.
- Retry after a failed or abandoned payment creates a new Paystack reference under the same order and a new `payment_transactions` row. The order id and reservation are preserved while unexpired.

### 5.4 Payment and order states

Payment transaction: `initialized`, `pending`, `success`, `failed`, `abandoned`, `refund_pending`, `refunded`, `partially_refunded`.
Order: `pending`, `paid`, `expired`, `cancelled`, `refunded`, `partially_refunded`.

Transitions are monotonic. An out of order event may never move a `success` back to `pending` or `failed`. The transition table is encoded in the database function, not only in application code. Pending is never treated as paid.

## 6. Fee Calculation

All amounts are `bigint` minor units (kobo, cents) with an ISO currency column. No floating point anywhere, including in JavaScript, where integer math is done with `BigInt` or safe integers and percentages are expressed in basis points.

Inputs: subtotal `S` (sum of item unit price times quantity), platform fee rate `p` = 200 bps, Paystack fee schedule (rate `r` in bps, flat `f`, flat waiver threshold `w`, cap `c`), `fee_bearer`.

- Platform fee `P = round_half_up(S * p / 10000)`, computed once per order. Never per ticket.
- Processing fee function `F(T)` is the provider's fee on a charged total `T`: `min(c, round_half_up(T * r / 10000) + (T >= w ? f : 0))` with the real schedule loaded from `fee_schedules`.
- `fee_bearer = organizer`: `T = S`, processing fee `F(S)`, organizer proceeds `S - P - F(S)`.
- `fee_bearer = attendee`: `T` is the smallest value such that `T - F(T) >= S`. Solve the closed form for the uncapped case, then verify by recomputing `F(T)` and adjust by one minor unit until the inequality holds. Proceeds `S - P`.
- Free tickets and zero totals never reach the payment provider.
- Guard: if `P + F(T) >= S`, reject the order for organizer-bearer events (non-positive proceeds) and require a minimum ticket price per currency.

Reconciliation: after verify, store the provider's reported `fees` next to the computed value. A mismatch above one minor unit raises a `reconciliation_flags` row and alerts. The calculator and verify path agree on rounding because both are covered by the same table of fixture cases.

Checkout shows ticket subtotal, processing fee (when attendee bears it), total and, for organizers, the deduction preview. The numbers shown are the numbers charged: the server returns the breakdown and the client renders it without recomputing.

## 7. Webhooks and Reliability

### 7.1 Verification

- Read the raw body with `request.text()`. Do not parse before verifying.
- Compute HMAC SHA-512 of the raw body with the Paystack secret key, compare with the `x-paystack-signature` header using a constant-time comparison. Reject on mismatch with 401 and no processing.
- Webhook route is excluded from session and CSRF handling and requires no cookies.

### 7.2 Persistence before processing

Insert into `payment_webhook_events (provider, event_id or derived hash, event_type, reference, payload, received_at, processed_at, status)` with a unique constraint on the provider event identity. A duplicate insert short-circuits with a 200. Processing is retried from this table, so a crash after insert loses nothing.

### 7.3 Processing rules

- `charge.success`: load the transaction by reference, assert amount, currency, order id, event id and user id equal the stored values, then call `finalize_paid_order`. Any mismatch marks the transaction `failed_validation`, creates a reconciliation flag and issues no ticket.
- `charge.failed` and abandoned: mark transaction, release the reservation when no other open transaction exists.
- Refund events: update refund rows and ticket states through the refund function.
- Settlement and transfer events, where Paystack sends them: update settlement status only, never ticket state.
- Unknown events are stored and acknowledged.
- `finalize_paid_order` takes `SELECT ... FOR UPDATE` on the order, is a no-op if already `paid`, and issues tickets using a unique key `(order_item_id, seat_index)` so a second call cannot create a second set.

### 7.4 Late and edge cases

| Case | Behavior |
| :-- | :-- |
| Webhook after browser closed | Webhook finalizes the order. Verify page later shows the ticket. |
| Verify page and webhook race | Row lock serializes. Second caller is a no-op. |
| Success arrives after reservation expired | Re-check inventory under lock. If inventory remains, issue tickets. If not, mark the order `paid_unfulfilled`, start an automatic full refund, notify the attendee. |
| Duplicate webhook | Unique key short-circuits. |
| Out of order events | Monotonic state table rejects regressions. |
| Browser refresh during checkout | Idempotency key returns the existing order. |
| Verification revoked mid-checkout | Initialization is rechecked at the moment of `create_checkout_order`. A transaction already initialized is allowed to complete and is refundable. New sales stop immediately. |
| Network failure calling Paystack initialize | Order stays `pending` with a reservation, retry reuses it. Expiry job cleans up. |
| Reconciliation drift | Scheduled job lists `pending` transactions older than 30 minutes and verifies them against Paystack. |

### 7.5 Inventory expiry

A scheduled job (reuse the existing scheduler in `src/lib/notifications/scheduler.ts` or Supabase cron, decided in Phase 0) expires reservations. Availability queries also ignore reservations past `expires_at`, so correctness never depends on the job running on time.

---

## 8. Data Model, Permissions and Tickets

### 8.1 Entities

Extend `event_participants` and `event_organizers`. Add the following. Every table has RLS enabled, foreign keys with explicit `ON DELETE` behavior, and indexes on every foreign key and every filter column used by dashboards.

| Table | Responsibility | Key constraints |
| :-- | :-- | :-- |
| `ticket_types` | Category, price, currency, quantity, sale window, status | `quantity >= 0`, `price_minor >= 0`, sale end after start |
| `orders` | A purchase attempt or completed purchase | unique `(user_id, event_id, idempotency_key)`, unique payment reference |
| `order_items` | Price snapshot per ticket type | `quantity > 0`, snapshot columns immutable |
| `inventory_reservations` | Held seats with `expires_at` | released or consumed exactly once |
| `payment_transactions` | One row per provider attempt, amounts, fees, provider payload | unique provider reference |
| `payment_webhook_events` | Raw events and processing state | unique provider event identity |
| `tickets` | One row per attendee seat, the right of entry | unique `(order_item_id, seat_index)`, unique `public_id` |
| `ticket_check_ins` | Append-only record of admissions and rejected attempts | one successful row per ticket |
| `refunds` | Refund request, decision, provider result, fee split | linked to order and transaction |
| `organizer_verifications` | Status, submission, provider result, rejection reason | one active row per organizer account |
| `payout_accounts` | Provider subaccount code and verified flag, no raw bank data stored beyond what the provider returns | one active per organizer |
| `fee_schedules` | Rates by provider, currency and effective date | non-overlapping ranges |
| `reconciliation_flags` | Mismatches needing review | |
| `external_ticket_clicks`, `external_attendee_imports` | Phase E tracking and imports | |
| `event_announcements`, `announcement_deliveries` | Phase D audit and dedupe | unique `(announcement_id, user_id)` |
| `rate_limits` | Postgres backed counters | unique `(key, window_start)` |

An order is the purchase, a ticket is a seat's right of entry, and a participant row is the user's relationship with the event. They are never merged.

Ticket statuses: `valid`, `checked_in`, `cancelled`, `refunded`, `expired`. There is no `pending_payment` ticket status.

### 8.2 Ticket security

- Each ticket has a `public_id` of 16 random bytes from a CSPRNG, base64url encoded. It is never derived from a sequential id.
- The QR encodes `es1.<public_id>.<signature>` where `signature` is an HMAC-SHA256 of the public id and event id with a server-only secret. It contains no personal data. Scans verify the signature before any database lookup, and the attendee can re-render the QR from any device because nothing secret is stored per ticket. The secret supports versioned rotation through the `es1` prefix.
- The backup code is a separate random value: 10 characters from an unambiguous alphabet (no `0`, `O`, `1`, `I`, `L`), about 50 bits of entropy. It is not derived from the QR or any id. Store a SHA-256 lookup hash for verification and an encrypted copy so the owner can view it again on the authenticated ticket screen.
- Lookups are always scoped to an event the staff member is permitted on.
- Backup code attempts are rate limited per staff user, per event and per IP, with a temporary lockout after repeated failures. Every failed attempt is logged.
- The backup code is an entry method only. It is not an account recovery mechanism. Cross-device access works because tickets belong to the account.

### 8.3 Check-in atomicity

```sql
UPDATE tickets SET status = 'checked_in', checked_in_at = now(), checked_in_by = $staff
WHERE id = $ticket AND event_id = $event AND status = 'valid'
RETURNING id;
```

Zero rows returned means the ticket is not admissible and a second query classifies why (already checked in, cancelled, refunded, other event, unknown). Two scanners racing see exactly one success. Results map to the outcomes list in section 10.

### 8.4 Permission matrix

Server-side checks only. Hiding a button is never authorization.

| Capability | owner | organizer | manager | moderator | check_in | admin |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| Edit event settings | yes | yes | limited | no | no | yes |
| Configure tickets | yes | yes | no | no | no | yes |
| View financials and payout | yes | no | no | no | no | yes |
| Request or approve refunds | yes | approve | no | no | no | yes |
| View participants | yes | yes | yes | yes | ticket holders of the event only, minimal fields | yes |
| Export participants | yes | yes | no | no | no | yes |
| Send announcements | yes | yes | yes | no | no | yes |
| Moderate campaigns | yes | yes | yes | yes | no | yes |
| Check in tickets | yes | yes | yes | no | yes | yes |
| Manage staff | yes | no | no | no | no | yes |

The matrix is stored as data (`role_permissions`) and read by `has_event_permission`. Existing organizer rows keep their current effective access until Phase 0 maps them to this matrix, with a migration that reports any row whose access would shrink.

## 9. Refunds, Cancellations and Event Changes

- Refund policy is a per-event setting chosen from approved presets (for example none, 7 days before, 48 hours before) and shown at checkout and on the ticket.
- An attendee submits a request. The request is not a promise. States: `requested`, `approved`, `rejected`, `processing`, `refunded`, `pending_funds`, `failed`.
- Approval needs the `refund` permission. Approved refunds call Paystack refund, then wait for the refund webhook before marking the order, payment and tickets.
- Ticket invalidation happens at approval time (status `cancelled`) so a refunded attendee cannot be scanned during the processing window. The final state is `refunded` after confirmation.
- Partial refund refunds named tickets, not an arbitrary amount, so ticket counts stay consistent with money.
- `pending_funds`: provider reports insufficient balance. The organizer is notified, the ticket stays invalid, and the refund retries on a schedule. EventSocial does not hold or advance funds (decision D5).
- Event cancellation: sets the event to cancelled, blocks new sales, queues full refunds for every paid order, notifies all confirmed attendees and ticket holders through the notification engine, and reports job progress to the organizer. Free RSVPs and registrations are notified without refunds.
- Material changes (date, venue) notify the audience. A configurable window lets attendees request a refund after a date or venue change even if the normal policy has closed.
- Organizer verification revoked: new sales stop, existing paid orders remain valid, a banner explains why. Open refunds continue.

## 10. Organizer Operations and Check-in

Extend `/dashboard/events/[id]`. Do not add a second dashboard.

- Overview metrics are computed from distinct sources so they never merge: confirmed attendees (RSVP), registrations by status, tickets sold (paid, non-refunded), revenue, refunds, checked in, remaining inventory (`quantity - sold - active reservations`).
- Metric queries run in SQL functions or views with an index plan, not by loading rows into the page.
- People management reuses the existing People tab with category filters. Exports stream server-side, strip payment references, escape spreadsheet formula prefixes and write an audit row.
- Check-in at `/dashboard/events/[id]/check-in`: camera QR scan, backup code entry, attendee search and manual admit by permitted staff (manual admit records the actor and a reason). Outcomes: valid, already checked in (with time and staff), invalid, cancelled, refunded, not paid, wrong event.
- Check-in staff are added by the event owner through a staff invitation tied to one event. Their policies expose only ticket verification fields: name, ticket type, status.
- Offline check-in is out of scope for V2. The scanner shows a clear offline state and points to manual lookup when the network is down. If added later it needs signed ticket manifests and a conflict resolution rule where the first synced scan wins.
- Financial overview is visible to owners only, separates sales, commission, processing fees, refunds, proceeds and settlement. A payout is shown as paid only after the provider settlement status says so.

## 11. Communications, External Ticketing, Analytics

### Communications (Phase D)

- Audiences are resolved server-side from `event_participants`, `tickets` and campaign participation tables. Audience selection by raw user id lists is not accepted.
- Preview shows message, audience name and recipient count before sending.
- Delivery goes through the existing notification engine. No new notification system. `announcement_deliveries` has a unique `(announcement_id, user_id)` for dedupe and a send is claimed with a status transition so a double submit cannot send twice.
- Rate limit per event (for example 5 announcements per hour). Log sender, audience, time and recipient count.
- Critical types (cancellation, date or venue change) bypass optional preferences according to the platform policy already defined in the notification engine. Others respect preferences.
- Organizers cannot send platform-wide messages. Audience scope is always one event.

### External ticketing (Phase E)

- Validate the URL: `https` only, no credentials in the URL, block `javascript:`, `data:` and private network hosts, optional provider domain allowlist, rendered with `rel="noopener noreferrer"`.
- Outbound clicks are recorded in a separate table and never create participant rows.
- Imports: CSV size and row limits, header validation, match by email to existing users, unique `(event_id, external_order_ref or email)` for safe re-import, row level error report, preview before commit. Imported holders are marked `source = external`.
- Provider integration layer is an interface with CSV as the first implementation. Provider APIs and signed webhooks come only after observed demand.

### Analytics

- Extend existing event analytics tables rather than adding dashboards. Add event types for checkout start, checkout success, payment failure and check-in.
- Views, clicks, registrations, purchases and attendance stay separate series.
- Revenue figures come from `payment_transactions` and `refunds`, never from client events.
- Campaign quality work (moderation, participation reporting, reporting inappropriate content) continues on existing campaign tables and avoids follower-based assumptions.

## 12. Team Execution Plan (6 Weeks, 4 Days per Week)

### 12.1 Team Roles and 4-Hour Daily Cadence

Every contributor works 4 hours per day, 4 days per week (16 hours/week per person, 48 team hours/week, 288 team hours across 6 weeks).

| Member | Role | Core Ownership | Daily Focus |
| :-- | :-- | :-- | :-- |
| Sanaullah | Tech Lead | Architecture, RLS/security specs, fee/crypto/webhook helpers, verification suites (`verify:m5` onward), PR reviews, weekly merges to `main` | ~2h hands-on lead deliverables + ~2h sync, PR reviews, merges, and release gating |
| Hardik | Backend, Payments & Reliability | Migrations, RLS helpers, Postgres money RPCs, Paystack adapter, webhooks, expiry/reconciliation jobs, check-in/refund/comms/import backends | Daily feature implementation, SQL/integration tests, and PR fixes |
| Favour | Full-Stack UI & Operations | Checkout flow, `/tickets` wallet, QR/backup screens, organizer dashboard extensions, check-in scanner UI, refund/comms/import UIs, responsive and dark-mode polish | Daily UI implementation, form validation, accessibility/theme checks, and PR fixes |

Daily 4-hour session structure (Days 1 to 4):

- **0:00 - 0:20 (Daily Sync)**: Confirm daily contracts, shared types, blockers, and verify everyone branched from the active weekly parent branch.
- **0:20 - 2:20 (Focused Execution)**: Hardik and Favour build their daily deliverables. Sanaullah completes his scoped daily engineering deliverables (specs, security/crypto/fee core, SQL audits, verification suites).
- **2:20 - 3:40 (PRs, Review & Merge)**: Hardik and Favour push daily branches, raise PRs using the PR template targeting the active weekly parent branch, and tag Sanaullah as reviewer. Sanaullah reviews, requests changes if needed, and merges approved PRs into the weekly parent branch.
- **3:40 - 4:00 (Checkpoint & Release)**: Pull the updated weekly parent branch and run `npm test`, `npx tsc --noEmit`, and `npm run build`. On Day 4, Sanaullah runs milestone verification, merges the weekly parent branch into `main`, and creates the next week's parent branch.

### 12.2 Branching and Pull Request Workflow

```text
main (protected, deployable)
  ^
  |  (End-of-week milestone PR by Sanaullah)
  |
feat/v2-w<week>-<milestone> (weekly parent branch cut from main)
  ^
  |  (Daily PRs using PR template, Sanaullah tagged as reviewer)
  |
feat/<member>-v2-w<week>-d<day>-<short-description>
```

1. **Start of week**: Sanaullah creates the weekly parent branch from latest `main` and pushes it to `origin`.
2. **Start of day**: Hardik, Favour, and Sanaullah pull the active weekly parent branch and cut their daily branch from it.
3. **Commit discipline**: Make frequent, small, atomic Conventional Commits (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`) with low change count per commit. Avoid unnecessary comments and never use em dashes.
4. **Raising PRs**: Push the daily branch and open a PR targeting the **active weekly parent branch** (never `main` directly). Complete [.github/pull_request_template.md](../.github/pull_request_template.md) and tag Sanaullah as the reviewer.
5. **Review and merge**: Sanaullah reviews, checks tests and security boundaries, and merges approved daily PRs into the active weekly parent branch.
6. **End of week (Day 4)**: After all Day 4 PRs are merged into the weekly parent branch, Sanaullah runs full verification checks and migration CI, opens the weekly milestone PR into `main` using the PR template, merges it into `main`, and creates the next week's parent branch.

### 12.3 Phases and Weeks

| Phase | Week | Weekly Parent Branch | Scope |
| :-- | :-- | :-- | :-- |
| 0 Stability and audit | 1 | `feat/v2-w1-stability-audit` | Audit `main`, migration blockers, RLS and role audit (including `event_organizers` exposure), participant status write paths, paid event behavior fix, Paystack confirmation (D1), architecture approval |
| A Foundation | 2 | `feat/v2-w2-payments-foundation` | Ticket types, orders, reservations, Paystack adapter, fee calculator, webhooks, idempotent issuance, organizer verification |
| B Wallet | 3 | `feat/v2-w3-tickets-wallet` | `/tickets`, ticket screen, QR and backup code, confirmation, home card, notifications |
| C Organizer ops | 4 | `feat/v2-w4-organizer-ops-checkin` | Overview, people, ticket management, financials, check-in, staff roles, exports, refunds |
| D Communications | 5 | `feat/v2-w5-comms-external-ticketing` | Announcements, audiences, delivery log |
| E External | 5 | `feat/v2-w5-comms-external-ticketing` | External URLs, click tracking, imports, integration interface |
| F Quality | 6 | `feat/v2-w6-analytics-qa-release` | Analytics, campaign reporting, refund and cancellation tests, security audit, QA, release |

### 12.4 Week-by-Week 4-Day Schedule

#### Week 1: Phase 0 - Stability and Audit

- **Parent branch**: `feat/v2-w1-stability-audit` (cut from `main` by Sanaullah on Day 1)
- **Pre-phase audit**: [docs/v2_phase0_audit.md](v2_phase0_audit.md) [DONE]
- **Paystack D1 & decisions tracker**: [docs/v2_paystack_inquiry_d1.md](v2_paystack_inquiry_d1.md) [DONE]
- **Expiry scheduler decision**: [docs/v2_expiry_scheduler_decision.md](v2_expiry_scheduler_decision.md) [DONE]
- **Phase 0 exit report**: [docs/v2_phase0_exit_report.md](v2_phase0_exit_report.md) [DONE]
- **Exit gate**: `verify:m5` passing, Phase 0 audit summary merged to `main`, next branch `feat/v2-w2-payments-foundation` created

| Day | Sanaullah (Tech Lead: ~2h work + ~2h review/merge) | Hardik (Backend, Payments & Reliability: 4h) | Favour (Full-Stack UI & Operations: 4h) |
| :-- | :-- | :-- | :-- |
| Day 1 | **[DONE]** Kicked off Paystack inquiry checklist (D1) in [docs/v2_paystack_inquiry_d1.md](v2_paystack_inquiry_d1.md), assigned owners for D1 to D7, published Phase 0 pre-phase audit note in [docs/v2_phase0_audit.md](v2_phase0_audit.md), created `feat/v2-w1-stability-audit`, and reviewed/merged Favour Day 1 PR #84. **[PENDING]** Review and merge Hardik Day 1 PR once submitted. | Audit `main` migration history, `event_organizers` public RLS policy, `organizer_role` enum constraint (`ALTER TYPE ... ADD VALUE` isolation), and `event_participants` INSERT/UPDATE write paths (`feat/hardik-v2-w1-d1-rls-audit`). | **[DONE]** Audited paid-event behavior in `/create` and `/events/[id]`, profile fields for ticket-holder full name, and `public_event_attendees` privacy exposure in [docs/v2_favour_w1_d1_paid_ui_audit.md](v2_favour_w1_d1_paid_ui_audit.md) (PR #84 merged). |
| Day 2 | **[DONE]** Designed `has_event_permission(event_id, permission)` contract, `role_permissions` data mapping, and migration diff report format in [docs/v2_permission_contract.md](v2_permission_contract.md) (`src/types/permissions.ts`, `src/lib/auth/permissions.ts`), and reviewed/merged Favour Day 2 close-out PR #88. **[PENDING]** Review and merge Hardik Day 2 PR once submitted. | Ship isolated migration adding `check_in` to `organizer_role` enum, `role_permissions` table, `has_event_permission` helper, and role-access diff report (`feat/hardik-v2-w1-d2-role-matrix`). | **[PARTIAL / DEFERRED]** Confirmed `profiles.full_name` sourcing in [docs/v2_favour_w1_d2_closeout.md](v2_favour_w1_d2_closeout.md) (PR #88 merged). Paid-event gating and verification-pending notice deferred to Week 2 pending `organizer_verifications` schema. |
| Day 3 | **[DONE]** Drafted `PaymentProvider` interface (`src/lib/payments/provider.ts`, `src/lib/payments/index.ts`), fee calculator rounding spec ([docs/v2_fee_rounding_spec.md](v2_fee_rounding_spec.md)), and `rate_limits` security contract ([docs/v2_rate_limits_contract.md](v2_rate_limits_contract.md)). **[PENDING]** Review and merge Day 3 PRs (`feat/sanaullah-v2-w1-d3-payment-contracts`). | Replace public `event_organizers` RLS with a restricted host-card public view, restrict `ticketed`/`attended`/`ticket_holder` writes to server-side only, update public attendee view, and add Postgres `rate_limits` table and RPC (`feat/hardik-v2-w1-d3-rls-hardening`). | Switch public host card reads to the new public view (removing direct `event_organizers` queries on public pages) and add feature-flag scaffolding for V2 payments and USD eligibility (`feat/favour-v2-w1-d3-host-view-flags`). |
| Day 4 | **[DONE]** Decided inventory expiry scheduler (`pg_cron` + read-time guard) in [docs/v2_expiry_scheduler_decision.md](v2_expiry_scheduler_decision.md), authored `verify:m5` (`scripts/v2-phase0/verify-milestone5.ts`, chained in `npm test`), published Phase 0 exit report in [docs/v2_phase0_exit_report.md](v2_phase0_exit_report.md), and reviewed/merged PRs #89 and #90. **[PENDING]** Merge weekly PR into `main` and cut `feat/v2-w2-payments-foundation`. | Verify Phase 0 migrations on clean and production-copy databases, confirm V1 records remain intact, and document staging down-scripts (`feat/hardik-v2-w1-d4-migration-verify`). | **[PARTIAL]** Completed source-level audit and runtime/atomic RSVP ticket-state guards in [docs/v2_favour_w1_d4_v1_smoke_audit.md](v2_favour_w1_d4_v1_smoke_audit.md) (PR #89 merged). Live browser smoke tests blocked on staging credentials and Hardik's RLS hardening. |

#### Week 2: Phase A - Foundation, Payments and Ticketing Core

- **Parent branch**: `feat/v2-w2-payments-foundation` (cut from `main` by Sanaullah at start of Week 2)
- **Exit gate**: `verify:m6` passing, Paystack test-mode flow verified behind feature flag, weekly PR merged to `main`, next branch `feat/v2-w3-tickets-wallet` created

| Day | Sanaullah (Tech Lead: ~2h work + ~2h review/merge) | Hardik (Backend, Payments & Reliability: 4h) | Favour (Full-Stack UI & Operations: 4h) |
| :-- | :-- | :-- | :-- |
| Day 1 | Finalize shared V2 payment/ticket contracts (`src/types/tickets.ts`, `src/types/payments.ts`) and write fee calculator unit test fixtures (organizer/attendee bearer, cap, flat waiver, rounding, multi-ticket); review and merge Day 1 PRs (`feat/sanaullah-v2-w2-d1-fee-fixtures`). | Add additive migrations for `ticket_types`, `fee_schedules`, `organizer_verifications`, `payout_accounts`, and `reconciliation_flags` with RLS, explicit `ON DELETE`, and indexes (`feat/hardik-v2-w2-d1-ticket-schema`). | Build ticket type configuration form (price, currency, quantity, sale window, locked indicators once orders exist) and organizer verification submission/status UI behind feature flag (`feat/favour-v2-w2-d1-ticket-types-ui`). |
| Day 2 | Implement `src/lib/payments/fees.ts` using integer/BigInt math and monotonic order/payment state transition map; review and merge Day 2 PRs (`feat/sanaullah-v2-w2-d2-fee-calc`). | Add migrations for `orders`, `order_items` (immutable snapshots), `inventory_reservations`, `payment_transactions`, `payment_webhook_events`, `tickets`, and atomic `create_checkout_order` RPC with idempotency key (`feat/hardik-v2-w2-d2-orders-rpc`). | Build paid checkout flow (ticket selector, attendee details, max-per-order limit UX, client idempotency UUID, and server-returned breakdown rendering with no client fee math) (`feat/favour-v2-w2-d2-checkout-ui`). |
| Day 3 | Implement webhook HMAC SHA-512 constant-time verifier and webhook fixture tests (valid/invalid signature, duplicate, out-of-order, amount/currency mismatch, late after expiry); review and merge Day 3 PRs (`feat/sanaullah-v2-w2-d3-webhook-fixtures`). | Implement `src/lib/payments/paystack.ts` (server-only env keys), webhook route handler (`request.text()`, persist before process, replay safety), `finalize_paid_order` (`SELECT ... FOR UPDATE`), and late-payment auto-refund trigger (`feat/hardik-v2-w2-d3-paystack-webhook`). | Build checkout callback verification page (calls server verify only, never marks paid client-side), pending/failed/abandoned retry states reusing open order, and verification-revoked banner (`feat/favour-v2-w2-d3-callback-retry-ui`). |
| Day 4 | Author `verify:m6` Phase A suite (fee fixtures, webhook fixtures, idempotency, unverified-organizer block), write exit report, merge weekly PR to `main`, and cut `feat/v2-w3-tickets-wallet`. | Add reservation expiry job, 30-minute pending-transaction reconciliation job, server-side block for unverified organizers on live edits, and fee mismatch `reconciliation_flags` logging (`feat/hardik-v2-w2-d4-expiry-reconcile`). | Polish checkout errors, mobile/desktop/dark-mode layouts, verify zero `NEXT_PUBLIC_` payment secrets in client code, and fix review feedback from Paystack test-mode walkthrough (`feat/favour-v2-w2-d4-checkout-polish`). |

#### Week 3: Phase B - Attendee Wallet and Confirmation Experience

- **Parent branch**: `feat/v2-w3-tickets-wallet` (cut from `main` by Sanaullah at start of Week 3)
- **Exit gate**: `verify:m7` passing, cross-device ticket access verified, weekly PR merged to `main`, next branch `feat/v2-w4-organizer-ops-checkin` created

| Day | Sanaullah (Tech Lead: ~2h work + ~2h review/merge) | Hardik (Backend, Payments & Reliability: 4h) | Favour (Full-Stack UI & Operations: 4h) |
| :-- | :-- | :-- | :-- |
| Day 1 | Implement ticket security crypto helpers (`public_id` 16 CSPRNG bytes base64url, versioned `es1.<public_id>.<signature>` HMAC-SHA256 QR signer/verifier, 10-char unambiguous backup code generator, SHA-256 hash, encryption helper) with unit tests; review and merge Day 1 PRs (`feat/sanaullah-v2-w3-d1-ticket-crypto`). | Update `finalize_paid_order` to persist `public_id`, holder name snapshot, backup code hash and encrypted copy; add owner-scoped ticket read functions and online meeting link access gate (`feat/hardik-v2-w3-d1-ticket-issuance`). | Build `/tickets` wallet list route with upcoming, past, and cancelled/refunded sections and empty states, strictly excluding RSVPs, registrations, and pending orders (`feat/favour-v2-w3-d1-tickets-list-ui`). |
| Day 2 | Audit QR and backup code exposure boundaries (no PII in QR, no sequential IDs, owner-only cross-device access, zero secret leaks) and add security unit tests; review and merge Day 2 PRs (`feat/sanaullah-v2-w3-d2-ticket-security-audit`). | Implement server-side ticket detail loader returning signed QR payload and decrypted backup code only to the owner, plus order receipt summary endpoint excluding internal secrets (`feat/hardik-v2-w3-d2-ticket-detail-api`). | Build `/tickets/[id]` screen displaying scannable QR, backup code copy/reveal, snapshotted holder name, event details, refund policy, and gated online link card (`feat/favour-v2-w3-d2-ticket-detail-ui`). |
| Day 3 | Review confirmation notification templates (paid, RSVP, registration pending/approved/rejected, late-payment refund) to guarantee RSVP never renders as a ticket; review and merge Day 3 PRs (`feat/sanaullah-v2-w3-d3-confirmation-templates`). | Wire ticket issuance, registration status changes, and late-payment refund notices into the existing Smart Notification Engine (`src/lib/notifications/engine.ts`) with dedupe keys and optional email hook behind D6 (`feat/hardik-v2-w3-d3-ticket-notifications`). | Build post-purchase confirmation view (distinct from RSVP confirmation), add Home/event-detail ticket shortcut card for holders, and connect ticket/order notification deep links (`feat/favour-v2-w3-d3-confirmation-ui`). |
| Day 4 | Author `verify:m7` Phase B suite (cross-device access, QR tamper rejection, RSVP vs ticket separation, online link gate), write exit report, merge weekly PR to `main`, and cut `feat/v2-w4-organizer-ops-checkin`. | Add database tests for backup code hash lookup, encrypted round-trip, wrong-user ticket denial, and online link denial for pending/rejected registrants (`feat/hardik-v2-w3-d4-ticket-db-tests`). | Polish `/tickets` and `/tickets/[id]` for mobile, desktop, dark-mode QR readability, loading skeletons, and print/screenshot friendly layout (`feat/favour-v2-w3-d4-wallet-polish`). |

#### Week 4: Phase C - Organizer Operations, Check-in and Refunds

- **Parent branch**: `feat/v2-w4-organizer-ops-checkin` (cut from `main` by Sanaullah at start of Week 4)
- **Exit gate**: `verify:m8` passing (parallel oversell, concurrent dual-scanner, staff financial denial), weekly PR merged to `main`, next branch `feat/v2-w5-comms-external-ticketing` created

| Day | Sanaullah (Tech Lead: ~2h work + ~2h review/merge) | Hardik (Backend, Payments & Reliability: 4h) | Favour (Full-Stack UI & Operations: 4h) |
| :-- | :-- | :-- | :-- |
| Day 1 | Define SQL overview metric view contracts (separate sources for RSVP, registrations by status, tickets sold, revenue, refunds, checked in, remaining inventory) and implement CSV formula-injection escaping helper (`=`, `+`, `-`, `@`) with tests; review and merge Day 1 PRs (`feat/sanaullah-v2-w4-d1-metrics-csv-spec`). | Add `ticket_check_ins` and `refunds` migrations with RLS, index-backed overview metrics RPC/view, and atomic `check_in_ticket` SQL update (`WHERE status = 'valid' RETURNING id`) with outcome classification (`feat/hardik-v2-w4-d1-checkin-refund-schema`). | Extend `/dashboard/events/[id]` Overview tab with separated V2 metric cards, Ticket Types management tab (with lock states), and updated People tab category filters (`feat/favour-v2-w4-d1-organizer-tabs-ui`). |
| Day 2 | Audit check-in rate limiting, staff invitation scoping, and `check_in` role RLS isolation (minimal fields only, zero financial access); review and merge Day 2 PRs (`feat/sanaullah-v2-w4-d2-checkin-rls-audit`). | Implement check-in verification service (QR HMAC pre-check, event-scoped lookup, backup code rate limit + lockout + failed-attempt logging, manual admit with actor and reason) and `check_in` staff invitation backend (`feat/hardik-v2-w4-d2-checkin-service`). | Build `/dashboard/events/[id]/check-in` scanner UI (camera QR scan, backup code entry, attendee search, manual admit dialog, clear outcome states, offline notice pointing to manual lookup) and staff invite UI (`feat/favour-v2-w4-d2-checkin-scanner-ui`). |
| Day 3 | Audit refund state machine (`requested`, `approved`, `rejected`, `processing`, `refunded`, `pending_funds`, `failed`), proportional platform-fee storage (D3), `tax_minor` (D4), and `pending_funds` rule (D5); review and merge Day 3 PRs (`feat/sanaullah-v2-w4-d3-refund-state-audit`). | Implement refund request/approve/reject actions, Paystack refund call + webhook reconciliation, ticket invalidation on approval, partial named-ticket refunds, and queue-based bulk refund job for event cancellation (`feat/hardik-v2-w4-d3-refund-service`). | Build attendee refund request UI on `/tickets/[id]`, organizer refunds queue and approval UI, owner-only Financials tab (sales, commission, processing fees, refunds, proceeds, settlement), and cancellation bulk-refund progress view (`feat/favour-v2-w4-d3-refunds-financials-ui`). |
| Day 4 | Author `verify:m8` Phase C suite (N-buyer oversell test, concurrent dual-scanner test, `check_in` role financial denial, CSV escaping), write exit report, merge weekly PR to `main`, and cut `feat/v2-w5-comms-external-ticketing`. | Implement permission-gated streaming server-side CSV export (strips payment references, escapes formulas, writes audit row) and material-change (date/venue) refund window hook (`feat/hardik-v2-w4-d4-csv-export-api`). | Wire server-side CSV export button with audit feedback, polish organizer dashboard dark mode/mobile views, and verify check-in outcome banners and staff-only restricted nav (`feat/favour-v2-w4-d4-ops-polish`). |

#### Week 5: Phase D - Communications and Phase E - External Ticketing

- **Parent branch**: `feat/v2-w5-comms-external-ticketing` (cut from `main` by Sanaullah at start of Week 5; Phase D and Phase E merge as separate PRs)
- **Exit gate**: `verify:m9` passing (unauthorized sender rejection, zero duplicate sends, clicks create no tickets, idempotent CSV re-import), weekly PR merged to `main`, next branch `feat/v2-w6-analytics-qa-release` created

| Day | Sanaullah (Tech Lead: ~2h work + ~2h review/merge) | Hardik (Backend, Payments & Reliability: 4h) | Favour (Full-Stack UI & Operations: 4h) |
| :-- | :-- | :-- | :-- |
| Day 1 | Define Phase D server-side audience contract (never raw user id lists) and implement external URL validator (`https` only, blocks `javascript:`, `data:`, credentials, private hosts) with unit tests; review and merge Day 1 PRs (`feat/sanaullah-v2-w5-d1-audience-url-guard`). | Add `event_announcements` and `announcement_deliveries` migrations (unique `(announcement_id, user_id)`), server-side audience resolver RPCs, and double-submit send claim transition using the existing notification engine (`feat/hardik-v2-w5-d1-comms-backend`). | Build organizer Announcements tab in `/dashboard/events/[id]` with audience selector, message composer, recipient-count preview before send, and delivery history log (`feat/favour-v2-w5-d1-comms-ui`). |
| Day 2 | Audit Phase D permissions (event-scoped only, no platform-wide messages, critical types bypass optional prefs, non-critical respect prefs) and sign off Phase D acceptance; review and merge Day 2 PRs (`feat/sanaullah-v2-w5-d2-comms-audit`). | Wire critical announcement triggers (cancellation, date/venue change) through existing notification engine, enforce 5/hour event rate limit via Postgres `rate_limits`, and add dedupe/authorization tests (`feat/hardik-v2-w5-d2-comms-limits`). | Complete Announcements rate-limit/error states, sender confirmation dialog, responsive and dark-mode polish, and finish Phase D PR independently of Phase E (`feat/favour-v2-w5-d2-comms-polish`). |
| Day 3 | Design `ExternalTicketingProvider` interface (CSV as first adapter) and review CSV import limits (file size, row cap, encoding, formula handling, duplicate safety); review and merge Day 3 PRs (`feat/sanaullah-v2-w5-d3-external-interface`). | Add `external_ticket_clicks` and `external_attendee_imports` migrations (unique `(event_id, external_order_ref or email)`), click-tracking action (never creates participant rows), and CSV parse/match/commit backend with `source = external` (`feat/hardik-v2-w5-d3-external-backend`). | Build external event outbound CTA tracking (`rel="noopener noreferrer"`) and organizer External Imports UI (CSV upload, validation preview, row-level error report, commit summary) (`feat/favour-v2-w5-d3-external-ui`). |
| Day 4 | Author `verify:m9` suite covering Phase D and Phase E acceptance checks, write Phase D and E exit reports, merge weekly PR to `main`, and cut `feat/v2-w6-analytics-qa-release`. | Verify external imports remain excluded from revenue, inventory, and public attendee views; add tests for duplicate CSV re-import and malicious URL payloads (`feat/hardik-v2-w5-d4-external-tests`). | Add Phase E empty/error/partial-import states, confirm external links never change participation counts in UI, and finish responsive/dark-mode polish (`feat/favour-v2-w5-d4-external-polish`). |

#### Week 6: Phase F - Analytics, Security Audit, QA and Release

- **Parent branch**: `feat/v2-w6-analytics-qa-release` (cut from `main` by Sanaullah at start of Week 6)
- **Exit gate**: All Section 14 release-gate checks passing, D1 confirmed (or feature flag kept off pending approval), weekly PR merged to `main`

| Day | Sanaullah (Tech Lead: ~2h work + ~2h review/merge) | Hardik (Backend, Payments & Reliability: 4h) | Favour (Full-Stack UI & Operations: 4h) |
| :-- | :-- | :-- | :-- |
| Day 1 | Lead security checklist (client-bundle secret scan, `event_organizers` exposure check, server-only env vars, webhook replay checks); review and merge Day 1 PRs (`feat/sanaullah-v2-w6-d1-security-audit`). | Extend analytics schema and queries with checkout start, checkout success, payment failure, and check-in events; verify revenue reads only from `payment_transactions` and `refunds` (`feat/hardik-v2-w6-d1-analytics-backend`). | Surface separated V2 analytics series in `/dashboard/events/[id]` and campaign reporting/moderation views without follower assumptions (`feat/favour-v2-w6-d1-analytics-ui`). |
| Day 2 | Run RLS audit across all roles (`owner`, `organizer`, `manager`, `moderator`, `check_in`, attendee, anonymous) and file findings; review and merge Day 2 PRs (`feat/sanaullah-v2-w6-d2-rls-audit`). | Execute Paystack test-mode end-to-end payment, refund, cancellation, and late-payment integration tests; fix reconciliation, race, or migration issues (`feat/hardik-v2-w6-d2-e2e-payments`). | Execute full mobile, desktop, and dark-mode QA sweep across checkout, `/tickets`, `/dashboard/events/[id]`, check-in scanner, announcements, and external imports; log and fix UI defects (`feat/favour-v2-w6-d2-ui-qa-sweep`). |
| Day 3 | Rehearse clean-DB and production-copy migrations, staging down-scripts, and feature-flag on/off safety; review and merge Day 3 PRs (`feat/sanaullah-v2-w6-d3-migration-rehearsal`). | Resolve remaining P0/P1 backend, RLS, and test issues; confirm `npm test` chains `verify:m0` through `verify:m9` and no payment references leak in exports (`feat/hardik-v2-w6-d3-backend-fixes`). | Resolve remaining P0/P1 UI and accessibility defects, verify mobile QR scan and offline fallback states, and polish empty/error copy (`feat/favour-v2-w6-d3-ui-fixes`). |
| Day 4 | Run full Section 14 release gate, confirm D1 status and feature-flag rollout plan, merge `feat/v2-w6-analytics-qa-release` into `main`, and verify CI migration deploy. | Support release-gate regression checks, validate production migration dry-run and post-deploy smoke checks, and close resolved backend audit items (`feat/hardik-v2-w6-d4-release-support`). | Support end-to-end release-gate UI walkthrough (free, registration, paid, check-in, external, comms, independence checks) and confirm staging/production parity (`feat/favour-v2-w6-d4-release-qa`). |

### 12.5 Acceptance by phase

- **0**: documented V1 baseline, blockers resolved or listed with owners, permission matrix approved, no client-writable `ticketed` or `attended` path, Paystack written confirmation or an explicit risk acceptance.
- **A**: free RSVP and registration pass tests, paid checkout works in test mode, verified payment issues tickets exactly once, failed and abandoned payments issue none, duplicate and out of order webhooks are safe, amount and currency mismatches issue nothing, unverified organizers cannot initialize payments including through event edits.
- **B**: tickets visible from another signed-in device, RSVP confirmation never shows as a ticket, QR and backup code verified by the check-in function.
- **C**: concurrent scans admit once, oversell test with N parallel buyers for fewer than N tickets passes, staff cannot read financials.
- **D and E**: unauthorized senders rejected, no duplicate notifications, external clicks create no tickets, duplicate imports are idempotent.
- **F**: release gate in section 14.

### 12.6 Delivery process and commit standards

Before each phase publish: existing files and tables, what works, what is missing, proposed changes, migration impact, security implications, blockers. After each phase publish: work done, files and migrations, tests, limitations, outstanding issues, deployment notes.

- **Small, frequent commits**: Split each day's work into multiple focused Conventional Commits with a low change count per commit instead of chunking unrelated edits into one commit.
- **Clean code and docs**: Do not add unnecessary comments and never use em dashes anywhere in code, comments, PR descriptions, or documentation.
- **PR discipline**: Every daily PR targets the active weekly parent branch (never `main`), uses [.github/pull_request_template.md](../.github/pull_request_template.md), and tags Sanaullah as reviewer.
- **Weekly merges**: Sanaullah merges the weekly parent branch into `main` at the end of Day 4 once tests and CI pass, then cuts the next week's parent branch from `main`.
- **Safe rollout**: Payment and ticketing code is not enabled in production until migration, webhook, RLS and end-to-end tests pass and the feature flag is switched on deliberately.

## 13. Testing Strategy

The repository's `npm test` runs `verify:m0` to `verify:m4`. Add `verify:m5` onward for V2 and keep them in the same chain and CI.

- Unit: fee calculator fixture table (organizer and attendee bearer, cap, flat waiver, rounding, multi-ticket), state transition table, URL validator, CSV escaping.
- Database: pgTAP or SQL scripts for RLS per role (owner, organizer, manager, moderator, check-in, attendee, anonymous), constraints, `finalize_paid_order` idempotency, concurrent reservation and check-in using parallel connections.
- Integration: Paystack test mode and recorded webhook fixtures with valid and invalid signatures, duplicate, out of order, late after expiry, amount mismatch, currency mismatch.
- End to end: the flows in section 14.
- Migrations: apply on a clean database and on a copy of production data, confirm V1 records are intact, rehearse the forward path. Rollback is feature flag based in production and a down script in staging.

## 14. Release Gate

All of the following must pass.

**Free and registration**: RSVP works, duplicate prevented, cancel works where permitted, correct confirmation, pending approval respected, rejected users are not confirmed attendees.

**Paid**: verified organizer can publish, unverified cannot accept payments even by editing a live event, correct breakdown shown, verified payment creates the correct tickets once, failed payment creates none, repeated webhook creates none, inventory cannot oversell, late payment after expiry is fulfilled or refunded, ticket accessible from another device.

**Verification**: valid QR and backup code accepted, used, refunded, cancelled and wrong-event tickets rejected, concurrent scans admit once, brute force attempts are throttled.

**External**: link opens, click creates no ticket, import associates correctly, duplicate import safe.

**Communications**: only authorized roles send, audience matches relationships, no duplicates, sender logged, critical updates delivered.

**Independence**: campaign participation, RSVP and ticket purchase never create each other.

**Quality**: RLS tested for all roles, mobile and desktop layouts, dark mode on touched pages, V1 behavior intact, migrations pass on clean and existing databases, no payment secrets or references exposed to unauthorized users, secrets absent from client bundles.

## 15. Risks

| Risk | Mitigation |
| :-- | :-- |
| Paystack approval or settlement terms differ from assumptions | Provider interface, feature flag, D1 gate |
| Rounding or fee schedule drift | Fee schedule as data, per-transaction reconciliation |
| Refunds when organizer balance is empty | `pending_funds` state, no EventSocial funding without a decision |
| Scope across six weeks | Phase PRs stay small, offline check-in and provider APIs deferred |
| Privilege regression from role matrix | Migration diff report before enforcing, tested per role |
