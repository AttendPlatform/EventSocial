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

| ID | Decision needed | Default used in this plan | Owner |
| :-- | :-- | :-- | :-- |
| D1 | Paystack confirmation of subaccount split, fee bearer mapping, settlement window, refund mechanics and USD support | Blocks Phase B go-live, not development | Product owner |
| D2 | Whether the platform fee is waived on tickets priced at zero inside a paid event | Zero price tickets are free tickets, no fee, no payment | Product owner |
| D3 | Platform fee on refund | Refunded proportionally | Product owner |
| D4 | VAT treatment of the platform fee | `tax_minor` column exists, value 0 | Finance |
| D5 | Who funds a refund when the organizer has already been settled and has insufficient balance | Refund stays `pending_funds`, organizer is notified, EventSocial does not fund it | Product owner |
| D6 | Email provider for confirmations | In-app and push first, email behind a configured provider | Tech lead |
| D7 | Reservation hold time | 15 minutes | Product owner |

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
