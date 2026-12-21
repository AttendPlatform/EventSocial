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
   - Migration CI (`.github/workflows/db-migration-ci.yml`) runs when a PR targets `main`, and deployment runs on merge to `main`.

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
At the start of your 4-hour session, sync your local environment with the latest changes in the weekly parent branch:

```bash
git checkout feat/w5-phase4-organizer-saved-launch
git pull origin feat/w5-phase4-organizer-saved-launch
```

### Step 2: Create Your Daily Branch
Create your feature branch directly from the updated weekly branch:

```bash
git checkout -b feat/uzair-w5-d9-organizer-shell
```

### Step 3: Review Specifications & Shared Types
Before writing code, check your daily objectives in [docs/v1_implementation_plan.md](docs/v1_implementation_plan.md) and review shared data contracts in `src/types/` (such as `src/types/campaigns.ts` and `src/types/discover.ts`).

### Step 4: Implement with Atomic Commits
Break your work into multiple logical, atomic commits as you progress. Follow the Conventional Commits format:
- `feat(scope): concise description` for new features
- `fix(scope): concise description` for bug fixes
- `refactor(scope): concise description` for structural refactoring
- `test(scope): concise description` for test additions

Example commits:
```bash
git commit -m "feat(ui): build AvatarStack component with privacy masking"
git commit -m "feat(ui): add SaveButton optimistic bookmark toggle"
git commit -m "test(ui): add visual test coverage for social proof stack"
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

#### Code Style Constraint
- **Zero em dashes (Unicode U+2014)**: Do not use the em dash character anywhere in code, JSX, comments, or documentation. Use standard hyphens (`-`), colons (`:`), or dots (`·`).

### Step 6: Push & Open a Pull Request
Push your daily branch to GitHub:

```bash
git push -u origin feat/uzair-w5-d9-organizer-shell
```

Open a Pull Request on GitHub:
- **Base branch**: The active weekly branch set up in advance by Sanaullah (e.g. `feat/w5-phase4-organizer-saved-launch`). Do NOT target `main` directly.
- **Compare branch**: The active weekly parent branch (e.g. `feat/w2-promotions-banners-admin`).
- **Title format**: `feat(w2): featured events, promotional banners & admin console`
- **Description**: Fill out the Pull Request template completely ([.github/pull_request_template.md](.github/pull_request_template.md)).

### Step 7: Review, Merge & Milestone Conclusion
- Verify all checks pass (`npm test`, `npx tsc --noEmit`, `npm run build`, and `verify:sn-*`).
- Merge the weekly parent branch into `main` and clean up stale branches.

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

### V1 Architectural Guardrails
Remember the constraints defined in Section 36 of the Development Brief:
- No complex recommendation engines (use deterministic location and date ranking).
- No PostGIS spatial queries (use simple bounding box and city presets).
- No direct credit card processing gateways (use external ticket links or ticket tier displays for V1).
- No full social network graphs (use `AvatarStack` social proof only).
- Keep single start and end dates (no recurring event series engine in V1).

---

## 5. Reference Specifications

When clarifying API contracts or database schemas during a 4-hour session:
1. Refer to [docs/smart_notification_implementation_plan.md](docs/smart_notification_implementation_plan.md) for the active smart notification roadmap.
2. Refer to [docs/v1_implementation_plan.md](docs/v1_implementation_plan.md) for the V1 architectural baseline.
3. Check the relevant migration in `supabase/migrations/` for database schema details.
