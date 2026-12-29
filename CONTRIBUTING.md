# EventSocial Engineering Contribution Guide

Welcome to the EventSocial engineering team. This guide outlines our development workflow, daily cadence, branch management strategy, and pull request standards.

All active V2 development follows the 6-week, 4-days-per-week roadmap specified in [docs/v2_implementation_plan.md](docs/v2_implementation_plan.md).

---

## 1. Engineering Ownership & Operating Cadence

### Team Structure
- **Sanaullah (Tech Lead)**:
  - Owns architectural decisions, RLS and security reviews, core fee/crypto/webhook helpers, and milestone verification suites (`verify:m5` onward).
  - Dedicates roughly 2 hours per day to hands-on lead deliverables and roughly 2 hours per day to daily sync, PR reviews, merging daily PRs into the active weekly parent branch, merging the weekly parent branch into `main`, and cutting the next week's parent branch.
- **Hardik (Backend, Payments & Reliability)**:
  - Owns database migrations, RLS helpers, Postgres money RPCs, Paystack integration, webhook reliability, expiry/reconciliation jobs, check-in/refund/communications/import backends, and SQL/integration tests.
- **Favour (Full-Stack UI & Operations)**:
  - Owns checkout UX, `/tickets` wallet and QR/backup screens, organizer dashboard extensions, check-in scanner UI, refund/communications/import UIs, and responsive dark-mode polish.

### The 4-Hour Daily Workflow
Engineering operates on a focused cadence of **4 hours per day, 4 days per week** (16 hours per week per person, 48 team hours per week).

Each day represents a self-contained unit of work:
1. Pull the active weekly parent branch created from `main` by Sanaullah.
2. Cut your daily branch from the active weekly parent branch and implement the day's deliverables from [docs/v2_implementation_plan.md](docs/v2_implementation_plan.md).
3. Run verification checks (`npm test`, `npx tsc --noEmit`, `npm run build`), make multiple small atomic commits, push your branch, raise a PR targeting the active weekly parent branch using [.github/pull_request_template.md](.github/pull_request_template.md), and tag Sanaullah as reviewer.
4. Sanaullah reviews and merges approved daily PRs into the weekly parent branch. At the end of Day 4, Sanaullah runs milestone verification, merges the weekly parent branch into `main` via PR, and creates the next week's parent branch from `main`.

---

## 2. Branching Strategy & Git Protocol

```
main (Production Ready - Protected)
  ^
  |  (End-of-Week Milestone PR merged by Sanaullah)
  |
feat/v2-w1-stability-audit          (Week 1 Parent Branch)
feat/v2-w2-payments-foundation      (Week 2 Parent Branch)
feat/v2-w3-tickets-wallet           (Week 3 Parent Branch)
feat/v2-w4-organizer-ops-checkin    (Week 4 Parent Branch)
feat/v2-w5-comms-external-ticketing (Week 5 Parent Branch)
feat/v2-w6-analytics-qa-release     (Week 6 Parent Branch)
  ^
  |  (Daily PRs targeting active weekly branch, Sanaullah tagged as reviewer)
  |
feat/<member>-v2-w<week>-d<day>-<short-description>
```

### Branch Hierarchy

1. **Production Branch (`main`)**:
   - Always deployable. Protected against direct commits.
   - Completed weekly parent branches are merged into `main` at the end of Day 4 by Sanaullah via PR.
   - Migration CI (`.github/workflows/db-migration-ci.yml`) runs against an isolated local Supabase instance when a PR targets `main`, and `.github/workflows/db-migration-deploy.yml` deploys pending migrations on merge to `main`.
   - **CI-Only Migration Rollouts**: Never run migration SQL manually against production (SQL Editor or local CLI). If a deploy workflow fails due to a transient error (such as rate limits or timeouts), re-run the workflow instead of applying SQL out-of-band. Both migration workflows pin Supabase CLI `3.8.0` to prevent release lookup rate limits and keep `--remote` flag compatibility. See [docs/database_schema_and_migration_plan.md](docs/database_schema_and_migration_plan.md) for the repair runbook.

2. **Weekly Parent Branches**:
   - Cut from `main` by Sanaullah at the start of each week:
     - Week 1 (Phase 0): `feat/v2-w1-stability-audit`
     - Week 2 (Phase A): `feat/v2-w2-payments-foundation`
     - Week 3 (Phase B): `feat/v2-w3-tickets-wallet`
     - Week 4 (Phase C): `feat/v2-w4-organizer-ops-checkin`
     - Week 5 (Phases D & E): `feat/v2-w5-comms-external-ticketing`
     - Week 6 (Phase F): `feat/v2-w6-analytics-qa-release`

3. **Daily Branches**:
   - Cut every working day from the active weekly parent branch using:
     `<type>/<member>-v2-w<week>-d<day>-<short-description>`
     - `feat/hardik-v2-w2-d2-orders-rpc`
     - `feat/favour-v2-w3-d1-tickets-list-ui`
     - `feat/sanaullah-v2-w2-d1-fee-fixtures`

---

## 3. Daily Step-by-Step Execution Guide

### Step 1: Start the Day & Sync
At the start of your 4-hour session, sync your local environment with the latest changes in the active weekly parent branch created by Sanaullah:

```bash
git checkout feat/v2-w2-payments-foundation
git pull origin feat/v2-w2-payments-foundation
```

### Step 2: Create Your Daily Branch
Create your daily branch directly from the updated weekly parent branch:

```bash
git checkout -b feat/hardik-v2-w2-d2-orders-rpc
```

### Step 3: Review Specifications & Shared Types
Before writing code, check your daily objectives in [docs/v2_implementation_plan.md](docs/v2_implementation_plan.md) and review shared data contracts in `src/types/`.

### Step 4: Implement with Small, Frequent Atomic Commits
Split each day's work into multiple small, focused commits rather than batching unrelated changes together. Keep the change count low per commit and total commit count high enough that each diff reads cleanly in review. Follow the Conventional Commits format:
- `feat(scope): concise description` for new features
- `fix(scope): concise description` for bug fixes
- `refactor(scope): concise description` for structural refactoring
- `test(scope): concise description` for test additions
- `docs(scope): concise description` for documentation updates
- `chore(scope): concise description` for maintenance or config updates

Example commits:
```bash
git commit -m "feat(tickets): add ticket types table migration"
git commit -m "feat(tickets): add RLS policies for ticket types"
git commit -m "test(payments): add fee calculator rounding fixtures"
```

### Step 5: Run Mandatory Verification Checks
Before opening a PR, you must verify that your code builds cleanly and introduces zero regressions:

```bash
# 1. Run automated test suites
npm test

# 2. Check for TypeScript compilation errors
npx tsc --noEmit

# 3. Verify production Next.js build
npm run build
```

#### Code Style Constraints
- **Zero em dashes (Unicode U+2014)**: Do not use the em dash character anywhere in code, JSX, comments, PR descriptions, or documentation. Use standard hyphens (`-`), colons (`:`), or commas.
- **No unnecessary comments**: Write self-explanatory code and docs. Only add comments when explaining a non-obvious constraint, security invariant, or workaround.

### Step 6: Push & Open a Pull Request
Push your daily branch to GitHub:

```bash
git push -u origin feat/hardik-v2-w2-d2-orders-rpc
```

Open a Pull Request on GitHub:
- **Base branch**: The active weekly parent branch created by Sanaullah (e.g. `feat/v2-w2-payments-foundation`). Do NOT target `main` directly.
- **Compare branch**: Your daily branch (e.g. `feat/hardik-v2-w2-d2-orders-rpc`).
- **Reviewer**: Always tag **Sanaullah** as the reviewer.
- **Title format**: `feat(v2-w2-d2): add orders, items, and checkout rpc`
- **Description**: Fill out the Pull Request template completely ([.github/pull_request_template.md](.github/pull_request_template.md)).

### Step 7: Review, Weekly Merge & Next Week Setup
- Sanaullah reviews each daily PR, checks security/RLS boundaries and test results, and merges approved PRs into the active weekly parent branch.
- At the end of Day 4, after all daily PRs are merged, Sanaullah runs milestone verification (`npm test`, `npx tsc --noEmit`, `npm run build`, and the phase's `verify:m*` suite), opens a weekly milestone PR targeting `main` using the PR template, merges it into `main` once CI passes, cleans up merged branches, and creates the next week's parent branch from updated `main`.

---

## 4. Codebase Architecture & Standards

### Directory Boundaries
- `src/components/ui/`: Generic reusable UI primitives (buttons, avatars, dialogs, badges).
- `src/components/<domain>/`: Domain-specific components (`events/`, `campaigns/`, `location/`, `notifications/`).
- `src/services/`: Server Actions and Supabase domain services (`events.service.ts`, `attendance.service.ts`).
- `src/stores/`: Client-side Zustand state stores (`useAuthStore.ts`, `useNotificationsStore.ts`).
- `src/types/`: Centralized TypeScript interfaces and type definitions.
- `src/lib/`: Low-level utilities, location providers, and Supabase client factories.

### Barrel Export Convention
When adding new components, hooks, types, or services, always re-export them from their directory's `index.ts` file so other files can import them cleanly:

```typescript
// Good:
import { AvatarStack, SaveButton } from "@/components/ui";
import { EventRow, ParticipationModel } from "@/types";

// Avoid deep imports:
import { AvatarStack } from "@/components/ui/AvatarStack";
```

### V2 Architectural Guardrails
V1 is complete. All V2 changes follow the constraints in [docs/v2_implementation_plan.md](docs/v2_implementation_plan.md):
- Route all payment provider calls through `PaymentProvider` (`src/lib/payments/provider.ts`). Never expose provider secret keys with `NEXT_PUBLIC_`.
- Perform all money, ticket issuance, attendance status, and check-in transitions server-side (Server Actions or `SECURITY DEFINER` Postgres functions). Never allow client writes to `ticketed`, `attended`, or `ticket_holder`.
- Use integer minor units (`bigint` / `BigInt`) for all monetary amounts and fee calculations. No floating-point math.
- Keep campaign participation, saves, RSVP, and ticket purchases strictly decoupled.
- Keep payment and USD features behind feature flags until D1 confirmation and release-gate checks pass.
- Do not add unnecessary comments or em dashes anywhere.

---

## 5. Reference Specifications

When clarifying API contracts or database schemas during a 4-hour session:
1. Refer to [docs/v2_implementation_plan.md](docs/v2_implementation_plan.md) for the active V2 roadmap, daily assignments, and release gate.
2. Refer to [docs/v2_phase0_audit.md](docs/v2_phase0_audit.md) for the Phase 0 pre-phase audit note and confirmed security/env findings.
3. Refer to [docs/v2_paystack_inquiry_d1.md](docs/v2_paystack_inquiry_d1.md) for the Paystack D1 confirmation checklist and D1-D7 decision register.
4. Refer to [docs/v2_permission_contract.md](docs/v2_permission_contract.md) for the `has_event_permission` contract, `role_permissions` seed mapping, and migration diff report format.
5. Refer to [docs/v2_fee_rounding_spec.md](docs/v2_fee_rounding_spec.md) for exact integer/`bigint` fee formulas, rounding rules, and reconciliation tolerances.
6. Refer to [docs/v2_rate_limits_contract.md](docs/v2_rate_limits_contract.md) for the Postgres `rate_limits` schema, `consume_rate_limit` RPC, and key namespacing rules.
7. Refer to [docs/v2_expiry_scheduler_decision.md](docs/v2_expiry_scheduler_decision.md) for the `pg_cron` inventory expiry scheduler ADR and `expire_stale_inventory_reservations` contract.
8. Refer to [docs/v2_phase0_exit_report.md](docs/v2_phase0_exit_report.md) for the Phase 0 exit summary, open PRs, and Week 2 handoff notes.
9. Refer to [docs/database_schema_and_migration_plan.md](docs/database_schema_and_migration_plan.md) for recovered schema history and migration rollout details.
10. Refer to [docs/smart_notification_implementation_plan.md](docs/smart_notification_implementation_plan.md) for the completed Smart Notification engine architecture.
11. Refer to [docs/v1_implementation_plan.md](docs/v1_implementation_plan.md) for the completed V1 architectural baseline.
12. Check the relevant migration in `supabase/migrations/` for exact table, RPC, and RLS definitions.
