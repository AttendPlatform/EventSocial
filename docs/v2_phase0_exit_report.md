# EventSocial V2 Phase 0: Exit Report (Week 1)

> **Phase**: Phase 0 - Stability and Audit (Week 1, Days 1 to 4)
> **Parent Branch**: `feat/v2-w1-stability-audit`
> **Author**: Sanaullah (Tech Lead)
> **Date**: 2026-12-25
> **Status**: Lead deliverables and Favour Day 1/2/4 close-outs merged; Hardik PRs and Favour Day 3/runtime smoke tests remain pending
> **Reference**: [docs/v2_implementation_plan.md](v2_implementation_plan.md) (Sections 12.4, 12.5, 12.6)

This report closes Sanaullah's Week 1 (Phase 0) engineering deliverables and records exact verification status, open PRs, known limitations, and Phase A readiness notes.

## 1. Work Completed (Sanaullah)

| Day | Deliverable | Merged / Active PR | Key Artifacts |
| :-- | :-- | :-- | :-- |
| Day 1 | Pre-phase audit note, Paystack D1 inquiry checklist, D1-D7 decision register, Week 1 parent branch | PR #81 (merged) | `docs/v2_phase0_audit.md`, `docs/v2_paystack_inquiry_d1.md`, `CONTRIBUTING.md`, `README.md` |
| Day 2 | `has_event_permission` contract, 34-row `role_permissions` mapping, diff report format & helper, `verify:v2-w1-d2` | PR #82 (merged) | `src/types/permissions.ts`, `src/lib/auth/permissions.ts`, `docs/v2_permission_contract.md`, `scripts/v2-phase0/verify-w1-d2-permissions.ts` |
| Day 3 | `PaymentProvider` interface, integer/`bigint` fee rounding spec, Postgres `rate_limits` contract, `verify:v2-w1-d3` | PR #83 (merged) | `src/lib/payments/provider.ts`, `src/lib/payments/index.ts`, `docs/v2_fee_rounding_spec.md`, `docs/v2_rate_limits_contract.md`, `scripts/v2-phase0/verify-w1-d3-contracts.ts` |
| Day 4 | Inventory expiry scheduler ADR (`pg_cron` + read-time guard), `verify:m5` chained into `npm test`, Phase 0 exit report | PR #86 (merged) | `docs/v2_expiry_scheduler_decision.md`, `scripts/v2-phase0/verify-milestone5.ts`, `docs/v2_phase0_exit_report.md`, `package.json` |

## 2. Files and Migrations Summary

- **SQL migrations added by Sanaullah in Phase 0**: None. Database migrations remain owned by Hardik per team ownership rules.
- **New application contracts and helpers**:
  - `src/types/permissions.ts` (re-exported via `src/types/index.ts`)
  - `src/lib/auth/permissions.ts`
  - `src/lib/payments/provider.ts`
  - `src/lib/payments/index.ts`
- **New Phase 0 verification scripts**:
  - `scripts/v2-phase0/verify-w1-d2-permissions.ts` (`npm run verify:v2-w1-d2`)
  - `scripts/v2-phase0/verify-w1-d3-contracts.ts` (`npm run verify:v2-w1-d3`)
  - `scripts/v2-phase0/verify-milestone5.ts` (`npm run verify:m5`, chained in `npm test`)
- **New Phase 0 documentation**:
  - `docs/v2_phase0_audit.md`
  - `docs/v2_paystack_inquiry_d1.md`
  - `docs/v2_permission_contract.md`
  - `docs/v2_fee_rounding_spec.md`
  - `docs/v2_rate_limits_contract.md`
  - `docs/v2_expiry_scheduler_decision.md`
  - `docs/v2_phase0_exit_report.md`

## 3. Decisions Recorded

- **Inventory expiry scheduler**: Chosen **Supabase `pg_cron`** (`expire_stale_inventory_reservations()` every 2 minutes + `rate_limits` pruning every 15 minutes) paired with mandatory read-time `expires_at > now()` filtering. External Paystack 30-minute reconciliation stays in a separate server-side job authenticated with `CRON_SECRET`. See [docs/v2_expiry_scheduler_decision.md](v2_expiry_scheduler_decision.md).
- **Open decisions D1 to D7**: Tracked in [docs/v2_paystack_inquiry_d1.md](v2_paystack_inquiry_d1.md). Written Paystack confirmation (D1) remains in progress and gates Phase B production enablement, not Phase A test-mode development behind feature flags.

## 4. Verification & Test Suite Status

- `npm run verify:v2-w1-d2`: 41 passed, 0 failed
- `npm run verify:v2-w1-d3`: 31 passed, 0 failed
- `npm run verify:m5`: chained into `npm test` covering all Phase 0 docs, permission matrix invariants, `PaymentProvider` contract, scheduler decision, exit report completeness, `NEXT_PUBLIC_` payment secret scan across `src/`, and zero em dashes.
- `npm test` (M0 through M5), `npx tsc --noEmit`, `npx eslint`, and `npm run build` are verified clean in the Day 4 PR before merge.

## 5. Limitations and Outstanding Issues

### Merged Team & Admin Pull Requests
- **PR #84** (`feat/favour-v2-w1-d1-paid-ui-audit` -> `feat/v2-w1-stability-audit`, merged to `main` via PR #87): Favour's Week 1 Day 1 paid UI and profile audit (`docs/v2_favour_w1_d1_paid_ui_audit.md`).
- **PR #85** (`feat/admin-dashboard-overview` -> `feat/v2-w1-stability-audit`, merged to `main` via PR #87): Initial `/admin` dashboard overview page (outside Phase 0 core scope) with Tech Lead review fixes.
- **PR #88** (`feat/favour-v2-w1-d2-paid-event-gating` -> `feat/v2-w1-stability-audit`, merged): Favour's Week 1 Day 2 close-out confirming `profiles.full_name` prefill sourcing and deferring verification-gated UI until Week 2 `organizer_verifications` lands (`docs/v2_favour_w1_d2_closeout.md`).
- **PR #89** (`feat/favour-v2-w1-d4-v1-smoke` -> `feat/v2-w1-stability-audit`, merged as partial guard): Source-level smoke-test audit (`docs/v2_favour_w1_d4_v1_smoke_audit.md`), runtime allowlist in `submitRegistrationAction`, and runtime/atomic ticket-state guards in `rsvpEvent()` (live smoke tests remain blocked on staging credentials and Hardik's RLS migration).
- **PR #90** (`feat/admin-dashboard-overview` -> `feat/v2-w1-stability-audit`, merged): Redesigned `/admin` overview backed by `public.get_admin_dashboard_summary(p_months)` RPC (`supabase/migrations/20261224120000_admin_dashboard_summary_rpc.sql`, `service_role` only).

### Pending Phase 0 Team Deliverables
- **Hardik**: Day 1 RLS audit, Day 2 isolated `check_in` enum / `role_permissions` / `has_event_permission` migration + diff report, Day 3 `event_organizers` public view / `event_participants` write lockdown / `rate_limits` migration, and Day 4 clean/prod-copy migration verification + staging down-scripts are not yet merged.
- **Favour**: Day 2 verification-gated UI and pending notice (deferred to Week 2 pending `organizer_verifications`), Day 3 host-view switch + V2/USD feature-flag scaffolding, and live Day 4 runtime smoke tests (blocked on staging credentials and Hardik's RLS hardening) remain pending.

### Known Technical Debt Flagged in Phase 0
- **`.env.example` vs `src/env.ts` drift**: `.env.example` uses `NEXT_PUBLIC_SUPABASE_ANON_KEY`, while `src/env.ts` validates `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- **`src/types/dashboard.ts` role drift**: `OrganizerRole` declares `"owner" | "admin" | "member"`, whereas the DB enum `public.organizer_role` uses `owner`, `organizer`, `manager`, `moderator` (plus V2 `check_in`). New V2 code uses `EventOrganizerRole` from `src/types/permissions.ts`.
- **`tsconfig.json` BigInt target**: `target: "ES2017"` rejects BigInt literals (`0n`, `10000n`); Week 2 Day 2 `src/lib/payments/fees.ts` must use `BigInt(...)` constructors unless target is bumped to `ES2020`.

## 6. Deployment Notes & Week 2 Handoff

- **Runtime and migration changes**: Phase 0 lead deliverables are contracts, pure helpers, verification scripts, and docs only. Separately, merged PRs #85/#90 added the `/admin` overview route and migration `20261224120000_admin_dashboard_summary_rpc.sql` (read-only summary function, `service_role` only); apply that migration and confirm `SUPABASE_SERVICE_ROLE_KEY` in staging and production Vercel environments before using `/admin`.
- **Feature flags**: Keep all V2 payment and USD flows disabled in production until D1 confirmation and Section 14 release-gate checks pass.
- **Week 2 branch readiness**: After the current weekly PR (`feat/v2-w1-stability-audit` -> `main`) is merged, cut `feat/v2-w2-payments-foundation` from updated `main` to start Phase A (keeping pending Hardik Phase 0 migrations and Favour Day 3/runtime smoke tasks tracked).
- **Next immediate Phase A lead task (Week 2, Day 1)**: Finalize `src/types/tickets.ts` and `src/types/payments.ts`, and author the fee calculator unit test fixtures.
