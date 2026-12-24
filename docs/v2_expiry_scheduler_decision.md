# EventSocial V2: Inventory Expiry Scheduler Decision

> **Phase**: Phase 0 - Stability and Audit (Week 1, Day 4)
> **Author**: Sanaullah (Tech Lead)
> **Status**: Decided (implementation in Week 2 Day 4)
> **Reference**: [docs/v2_implementation_plan.md](v2_implementation_plan.md) (Sections 7.5, 12.4)

This note resolves the Phase 0 decision between reusing the existing notification HTTP cron (`src/app/api/notifications/cron/route.ts` and `src/lib/notifications/scheduler.ts`) versus scheduling inventory reservation expiry with Supabase Cron (`pg_cron`).

## 1. Decision

Use **Supabase `pg_cron`** as the primary scheduler for database-only cleanup jobs:

1. **Inventory reservation expiry**: call `public.expire_stale_inventory_reservations()` every 2 minutes via `pg_cron`.
2. **Rate-limit bucket pruning**: call batched cleanup on `public.rate_limits` (Section 2 of [docs/v2_rate_limits_contract.md](v2_rate_limits_contract.md)) every 15 minutes via `pg_cron`.

Keep **read-time expiry filtering** mandatory in every availability query so correctness never depends on the scheduler running on time:

```sql
AND ir.status = 'active'
AND ir.expires_at > timezone('utc'::text, now())
```

Keep **external-provider reconciliation** (checking `pending` transactions older than 30 minutes against Paystack) outside `pg_cron` in a dedicated server-side route/function authenticated with constant-time `CRON_SECRET` comparison (matching `src/app/api/notifications/cron/route.ts`), because it performs outbound HTTPS calls through `PaymentProvider.verify`.

## 2. Options Evaluated

| Criterion | Option A: Existing Notification Cron (`/api/notifications/cron`) | Option B: Supabase `pg_cron` (Chosen) |
| :-- | :-- | :-- |
| Repo scheduling status | No `vercel.json` cron config exists; requires external pinger | Managed directly inside Postgres |
| Failure domain | Coupled to push/reminder dispatch loops and serverless timeouts | Isolated SQL execution with zero HTTP hop or cold start |
| Latency / cadence | Typically slower due to mixed notification batch work | Reliable 2-minute interval with minimal overhead |
| Secret exposure | Requires `CRON_SECRET` and `SUPABASE_SERVICE_ROLE_KEY` on caller | Zero HTTP secrets or network surface |
| Outbound HTTP calls | Supported (needed for Paystack reconciliation) | Not primary fit; reserved for DB-only state transitions |

## 3. Contract for `expire_stale_inventory_reservations` (Week 2 Day 4)

Hardik's Week 2 Day 4 migration must satisfy these invariants:

1. **Atomic locking and non-blocking batches**: select candidate rows with `FOR UPDATE SKIP LOCKED` and a batch cap (`LIMIT 500`) so overlapping runs never deadlock or stall checkout transactions.
2. **Monotonic safety**: never move an order to `expired` if any linked `payment_transactions` row is in `success`, `refund_pending`, `refunded`, or `partially_refunded`, or if the order is already `paid` or `paid_unfulfilled`.
3. **Server-only privileges**: `REVOKE ALL ON FUNCTION public.expire_stale_inventory_reservations() FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role;`.
4. **Idempotency**: running the function multiple times back-to-back returns `0` expired rows on subsequent calls with no side effects.
5. **Staging fallback**: if a staging environment disables `pg_cron`, a dedicated `POST /api/payments/cron/expire` route (separate from `/api/notifications/cron`) may invoke the RPC using constant-time `CRON_SECRET` verification.

## 4. Boundary Summary

- `src/app/api/notifications/cron/route.ts`: remains strictly for notifications, reminders, organizer insights, and abandoned-action recovery.
- `pg_cron` (Postgres): owns `expire_stale_inventory_reservations()` and expired `rate_limits` row pruning.
- Dedicated payment reconciliation job (Week 2 Day 4): owns 30-minute pending-transaction verification against Paystack and `reconciliation_flags` creation.
