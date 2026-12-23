# EventSocial V2: Fee Calculator Rounding Specification

> **Phase**: Phase 0 - Stability and Audit (Week 1, Day 3)
> **Author**: Sanaullah (Tech Lead)
> **Status**: Approved spec (implementation in Week 2 Day 2: `src/lib/payments/fees.ts`)
> **Reference**: [docs/v2_implementation_plan.md](v2_implementation_plan.md) (Section 6)
> **Related Contract**: `src/lib/payments/provider.ts`

This specification defines exact integer/`bigint` arithmetic, rounding policy, boundary guards, reconciliation rules, and test fixtures for EventSocial V2 fee calculation. All monetary amounts are stored and computed in minor units (kobo for `NGN`, cents for `USD`). Floating-point math is prohibited in both TypeScript and SQL.

> TypeScript note: `tsconfig.json` currently targets `ES2017`, which rejects BigInt literals (such as `0n` or `10000n`). Use `BigInt(...)` constructors in `src/lib/payments/fees.ts` and verification scripts unless the compiler target is raised to `ES2020` or newer.

## 1. Inputs and Schedule Validation

| Symbol | Type | Meaning | Constraint |
| :-- | :-- | :-- | :-- |
| `S` | `bigint` | Order ticket subtotal (`sum(unit_price_minor * quantity)`) | `S >= 0n` |
| `p` | `bigint` | EventSocial platform fee rate in basis points | `0n <= p < 10000n` (default `200n` = 2%) |
| `r` | `bigint` | Provider percentage fee rate in basis points | `0n <= r < 10000n` |
| `f` | `bigint` | Provider flat fee in minor units | `f >= 0n` |
| `w` | `bigint` | Flat-fee threshold (flat fee applies when `T >= w`) | `w >= 0n` |
| `c` | `bigint \| null` | Provider per-transaction fee cap (`null` if uncapped) | `c === null \|\| c >= 0n` |
| `feeBearer` | `"organizer" \| "attendee"` | Who pays the processing fee | Required |

Reject any schedule or input that violates these constraints before computing fees. Free tickets and orders with `S === 0n` never invoke `PaymentProvider.initialize`.

## 2. Exact Integer Primitives

1. **Half-up integer division** (for `n >= 0n`, `d > 0n`):
   ```text
   roundHalfUp(n, d) = (2n * n + d) / (2n * d)
   ```
   Using `2n * n + d` divided by `2n * d` produces exact half-up rounding for both even and odd denominators.

2. **Ceiling integer division** (for `n >= 0n`, `d > 0n`):
   ```text
   ceilDiv(n, d) = (n + d - 1n) / d
   ```

3. **Platform fee** (computed once per order, never per ticket):
   ```text
   P = roundHalfUp(S * p, 10000n)
   ```

4. **Processing fee function** on charged total `T`:
   ```text
   raw = roundHalfUp(T * r, 10000n) + (T >= w ? f : 0n)
   F(T) = (c !== null && raw > c) ? c : raw
   ```

## 3. Bearer Formulas

### 3.1 `feeBearer = "organizer"`

- `T = S`
- `processingFee = F(S)`
- `organizerProceeds = S - P - processingFee`
- **Guard**: Reject the order when `P + processingFee >= S` (non-positive organizer proceeds).

### 3.2 `feeBearer = "attendee"`

We seek the smallest integer `T >= S` such that `T - F(T) >= S`, with `organizerProceeds = S - P`.

Because `F(T)` has a step jump at `T = w` and an upper ceiling at `c`, compute regime-aware candidates in O(1) and pick the smallest feasible one:

1. `tNoFlat = ceilDiv(S * 10000n, 10000n - r)`: feasible when `tNoFlat < w` and `tNoFlat - F(tNoFlat) >= S`.
2. `tFlat = ceilDiv((S + f) * 10000n, 10000n - r)`: feasible when `tFlat - F(tFlat) >= S`.
3. `tCap = S + c` (when `c !== null`): always feasible because `F(S + c) <= c`.

Set `T` to the smallest feasible candidate from the set above, then verify with a bounded single-unit adjustment loop:

```text
while T - F(T) < S:
  T = T + 1n
while T > S and (T - 1n) - F(T - 1n) >= S:
  T = T - 1n
```

- `processingFee = F(T)`
- `organizerProceeds = S - P`
- **Guard**: Reject if `P >= S` (non-positive organizer proceeds).
- **Invariant**: `T - processingFee >= S` and `(T - 1n) - F(T - 1n) < S` (when `T > S`).

Note on waiver crossing: if `S` sits just below `w` (for example `S = 249000n` when `w = 250000n`), `tNoFlat` crosses `w` and triggers `f`. Selecting `tFlat` directly avoids thousands of `+1n` iterations and finds the exact minimum `T` in O(1).

## 4. Minimum Price and Tax Fields

- Per-currency minimum paid ticket prices are enforced at ticket configuration and checkout initialization using `fee_schedules` data.
- VAT or tax on the platform fee (decision D4) is stored as `tax_minor` (`bigint`, default `0n`). No tax math is applied until Finance confirms D4.
- Zero-price tickets inside a paid event follow decision D2 default (free ticket, no fee, no payment call).
- Checkout renders the exact server-returned breakdown (`subtotalMinor`, `processingFeeMinor`, `totalMinor`, `platformFeeMinor`, `organizerProceedsMinor`) with zero client-side recomputation.

## 5. Reconciliation Tolerance

After `PaymentProvider.verify` or webhook `charge.success`, store the provider's `reportedFeeMinor` alongside the computed `processingFeeMinor`.

- If `reportedFeeMinor !== null` and `abs(reportedFeeMinor - processingFeeMinor) > 1n`, insert a `reconciliation_flags` row for review.
- Do not block ticket issuance for a fee-only mismatch when `amountMinor`, `currency`, `orderId`, `eventId`, and `userId` all match. Any amount/currency/identity mismatch fails validation (`failed_validation`) and issues no tickets.

## 6. Worked Fixture Table (Illustrative Test Schedule)

> Note: Schedule values below (`r = 150n`, `f = 10000n`, `w = 250000n`, `c = 200000n`, `p = 200n`) are illustrative NGN test fixtures only. Production rates load from `fee_schedules` after written Paystack confirmation (decision D1).

| Case | `S` (kobo) | Bearer | `P` | `F(T)` | `T` (charged) | Organizer Proceeds | Expected Guard |
| :-- | --: | :-- | --: | --: | --: | --: | :-- |
| Below waiver | `100000` | `organizer` | `2000` | `1500` | `100000` | `96500` | pass |
| Below waiver | `100000` | `attendee` | `2000` | `1523` | `101523` | `98000` | pass |
| Near waiver crossing | `249000` | `attendee` | `4980` | `13944` | `262944` | `244020` | pass |
| At waiver threshold | `250000` | `organizer` | `5000` | `13750` | `250000` | `231250` | pass |
| At waiver threshold | `250000` | `attendee` | `5000` | `13959` | `263959` | `245000` | pass |
| Standard order | `500000` | `organizer` | `10000` | `17500` | `500000` | `472500` | pass |
| Standard order | `500000` | `attendee` | `10000` | `17766` | `517766` | `490000` | pass |
| Capped order | `20000000` | `organizer` | `400000` | `200000` | `20000000` | `19400000` | pass |
| Capped order | `20000000` | `attendee` | `400000` | `200000` | `20200000` | `19600000` | pass |
| Half-up rounding (`200.5 -> 201`) | `10025` | `organizer` | `201` | `150` | `10025` | `9674` | pass |
| Tiny non-positive (`w = 0`) | `100` | `organizer` | `2` | `10002` | `100` | `-9904` | reject |
