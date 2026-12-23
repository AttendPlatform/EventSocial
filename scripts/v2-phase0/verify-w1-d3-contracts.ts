import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type * as ProviderModule from "../../src/lib/payments/provider";

interface CheckResult {
  name: string;
  passed: boolean;
  details?: string;
}

interface FeeScheduleFixture {
  rateBps: bigint;
  flatMinor: bigint;
  waiverThresholdMinor: bigint;
  capMinor: bigint | null;
}

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const BPS_BASE = BigInt(10000);
const DEFAULT_PLATFORM_BPS = BigInt(200);

const results: CheckResult[] = [];

function check(name: string, condition: boolean, details?: string) {
  results.push({ name, passed: condition, details });
  const symbol = condition ? "PASS" : "FAIL";
  console.log(`[${symbol}] ${name}${details ? ` (${details})` : ""}`);
}

function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (TWO * numerator + denominator) / (TWO * denominator);
}

function ceilDiv(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator - ONE) / denominator;
}

function processingFee(total: bigint, schedule: FeeScheduleFixture): bigint {
  const pct = roundHalfUp(total * schedule.rateBps, BPS_BASE);
  const flat = total >= schedule.waiverThresholdMinor ? schedule.flatMinor : ZERO;
  const raw = pct + flat;
  if (schedule.capMinor !== null && raw > schedule.capMinor) {
    return schedule.capMinor;
  }
  return raw;
}

function computeBreakdown(
  subtotal: bigint,
  bearer: "organizer" | "attendee",
  schedule: FeeScheduleFixture,
  platformBps = DEFAULT_PLATFORM_BPS
) {
  const platformFee = roundHalfUp(subtotal * platformBps, BPS_BASE);
  if (bearer === "organizer") {
    const fee = processingFee(subtotal, schedule);
    const proceeds = subtotal - platformFee - fee;
    return {
      total: subtotal,
      platformFee,
      processingFee: fee,
      proceeds,
      rejected: proceeds <= ZERO,
    };
  }

  const candidates: bigint[] = [];
  const tNoFlat = ceilDiv(subtotal * BPS_BASE, BPS_BASE - schedule.rateBps);
  if (
    tNoFlat < schedule.waiverThresholdMinor &&
    tNoFlat - processingFee(tNoFlat, schedule) >= subtotal
  ) {
    candidates.push(tNoFlat);
  }

  const tFlat = ceilDiv((subtotal + schedule.flatMinor) * BPS_BASE, BPS_BASE - schedule.rateBps);
  if (tFlat - processingFee(tFlat, schedule) >= subtotal) {
    candidates.push(tFlat);
  }

  if (schedule.capMinor !== null) {
    candidates.push(subtotal + schedule.capMinor);
  }

  let total = candidates.reduce((min, val) => (val < min ? val : min));
  while (total - processingFee(total, schedule) < subtotal) {
    total += ONE;
  }
  while (total > subtotal && total - ONE - processingFee(total - ONE, schedule) >= subtotal) {
    total -= ONE;
  }

  const fee = processingFee(total, schedule);
  const proceeds = subtotal - platformFee;
  return {
    total,
    platformFee,
    processingFee: fee,
    proceeds,
    rejected: proceeds <= ZERO,
  };
}

async function runVerification() {
  const cwd = process.cwd();
  const providerPath = resolve(cwd, "src/lib/payments/provider.ts");
  const indexPath = resolve(cwd, "src/lib/payments/index.ts");
  const feeSpecPath = resolve(cwd, "docs/v2_fee_rounding_spec.md");
  const rateLimitDocPath = resolve(cwd, "docs/v2_rate_limits_contract.md");
  const planDocPath = resolve(cwd, "docs/v2_implementation_plan.md");
  const contributingPath = resolve(cwd, "CONTRIBUTING.md");
  const readmePath = resolve(cwd, "README.md");

  check("src/lib/payments/provider.ts exists", existsSync(providerPath));
  check("src/lib/payments/index.ts exists", existsSync(indexPath));
  check("docs/v2_fee_rounding_spec.md exists", existsSync(feeSpecPath));
  check("docs/v2_rate_limits_contract.md exists", existsSync(rateLimitDocPath));

  const providerSource = readFileSync(providerPath, "utf8");
  const indexSource = readFileSync(indexPath, "utf8");

  check(
    "PaymentProvider defines initialize, verify, refund, verifyWebhookSignature",
    providerSource.includes("initialize(input: InitializePaymentInput)") &&
      providerSource.includes("verify(reference: string)") &&
      providerSource.includes("refund(input: RefundPaymentInput)") &&
      providerSource.includes("verifyWebhookSignature(")
  );
  check(
    "PaymentProvider uses bigint minor units and zero NEXT_PUBLIC_ references",
    providerSource.includes("amountMinor: bigint;") &&
      providerSource.includes("reportedFeeMinor: bigint | null;") &&
      !providerSource.includes("NEXT_PUBLIC_")
  );
  check(
    "PaymentProvider statuses include failed_validation and paid_unfulfilled",
    providerSource.includes('"failed_validation"') &&
      providerSource.includes('"paid_unfulfilled"') &&
      providerSource.includes('"pending_funds"')
  );
  check(
    "src/lib/payments/index.ts re-exports PaymentProvider and PaymentProviderError",
    indexSource.includes("PaymentProvider") &&
      indexSource.includes('export { PaymentProviderError } from "./provider";')
  );

  const { PaymentProviderError } = (await import(
    new URL("../../src/lib/payments/provider.ts", import.meta.url).href
  )) as typeof ProviderModule;

  const retryableErr = new PaymentProviderError("paystack", "rate_limited", "Too many requests", {
    statusCode: 429,
  });
  const nonRetryableErr = new PaymentProviderError(
    "paystack",
    "insufficient_balance",
    "Insufficient balance"
  );
  const overrideErr = new PaymentProviderError("paystack", "timeout", "Timed out", {
    retryable: false,
    cause: 0,
  });

  check(
    "PaymentProviderError defaults retryable and preserves falsy cause",
    retryableErr.retryable === true &&
      retryableErr.statusCode === 429 &&
      nonRetryableErr.retryable === false &&
      nonRetryableErr.statusCode === null &&
      overrideErr.retryable === false &&
      overrideErr.cause === 0
  );

  check(
    "roundHalfUp handles both even and odd denominators accurately",
    roundHalfUp(ONE, TWO) === ONE &&
      roundHalfUp(TWO, BigInt(4)) === ONE &&
      roundHalfUp(BigInt(3), TWO) === TWO &&
      roundHalfUp(BigInt(5), BigInt(3)) === TWO &&
      roundHalfUp(BigInt(4), BigInt(3)) === ONE &&
      roundHalfUp(BigInt(10025) * DEFAULT_PLATFORM_BPS, BPS_BASE) === BigInt(201)
  );

  const ngnSchedule: FeeScheduleFixture = {
    rateBps: BigInt(150),
    flatMinor: BigInt(10000),
    waiverThresholdMinor: BigInt(250000),
    capMinor: BigInt(200000),
  };

  const fixtures: Array<{
    name: string;
    subtotal: bigint;
    bearer: "organizer" | "attendee";
    schedule: FeeScheduleFixture;
    expectedP: bigint;
    expectedF: bigint;
    expectedT: bigint;
    expectedProceeds: bigint;
    expectedRejected: boolean;
  }> = [
    {
      name: "NGN below waiver (organizer)",
      subtotal: BigInt(100000),
      bearer: "organizer",
      schedule: ngnSchedule,
      expectedP: BigInt(2000),
      expectedF: BigInt(1500),
      expectedT: BigInt(100000),
      expectedProceeds: BigInt(96500),
      expectedRejected: false,
    },
    {
      name: "NGN below waiver (attendee)",
      subtotal: BigInt(100000),
      bearer: "attendee",
      schedule: ngnSchedule,
      expectedP: BigInt(2000),
      expectedF: BigInt(1523),
      expectedT: BigInt(101523),
      expectedProceeds: BigInt(98000),
      expectedRejected: false,
    },
    {
      name: "NGN near waiver crossing (attendee)",
      subtotal: BigInt(249000),
      bearer: "attendee",
      schedule: ngnSchedule,
      expectedP: BigInt(4980),
      expectedF: BigInt(13944),
      expectedT: BigInt(262944),
      expectedProceeds: BigInt(244020),
      expectedRejected: false,
    },
    {
      name: "NGN at waiver (organizer)",
      subtotal: BigInt(250000),
      bearer: "organizer",
      schedule: ngnSchedule,
      expectedP: BigInt(5000),
      expectedF: BigInt(13750),
      expectedT: BigInt(250000),
      expectedProceeds: BigInt(231250),
      expectedRejected: false,
    },
    {
      name: "NGN at waiver (attendee)",
      subtotal: BigInt(250000),
      bearer: "attendee",
      schedule: ngnSchedule,
      expectedP: BigInt(5000),
      expectedF: BigInt(13959),
      expectedT: BigInt(263959),
      expectedProceeds: BigInt(245000),
      expectedRejected: false,
    },
    {
      name: "NGN standard (organizer)",
      subtotal: BigInt(500000),
      bearer: "organizer",
      schedule: ngnSchedule,
      expectedP: BigInt(10000),
      expectedF: BigInt(17500),
      expectedT: BigInt(500000),
      expectedProceeds: BigInt(472500),
      expectedRejected: false,
    },
    {
      name: "NGN standard (attendee)",
      subtotal: BigInt(500000),
      bearer: "attendee",
      schedule: ngnSchedule,
      expectedP: BigInt(10000),
      expectedF: BigInt(17766),
      expectedT: BigInt(517766),
      expectedProceeds: BigInt(490000),
      expectedRejected: false,
    },
    {
      name: "NGN capped (organizer)",
      subtotal: BigInt(20000000),
      bearer: "organizer",
      schedule: ngnSchedule,
      expectedP: BigInt(400000),
      expectedF: BigInt(200000),
      expectedT: BigInt(20000000),
      expectedProceeds: BigInt(19400000),
      expectedRejected: false,
    },
    {
      name: "NGN capped (attendee)",
      subtotal: BigInt(20000000),
      bearer: "attendee",
      schedule: ngnSchedule,
      expectedP: BigInt(400000),
      expectedF: BigInt(200000),
      expectedT: BigInt(20200000),
      expectedProceeds: BigInt(19600000),
      expectedRejected: false,
    },
    {
      name: "NGN half-up rounding (organizer)",
      subtotal: BigInt(10025),
      bearer: "organizer",
      schedule: ngnSchedule,
      expectedP: BigInt(201),
      expectedF: BigInt(150),
      expectedT: BigInt(10025),
      expectedProceeds: BigInt(9674),
      expectedRejected: false,
    },
    {
      name: "NGN tiny non-positive guard (organizer)",
      subtotal: BigInt(100),
      bearer: "organizer",
      schedule: { ...ngnSchedule, waiverThresholdMinor: ZERO },
      expectedP: TWO,
      expectedF: BigInt(10002),
      expectedT: BigInt(100),
      expectedProceeds: BigInt(-9904),
      expectedRejected: true,
    },
  ];

  for (const fx of fixtures) {
    const out = computeBreakdown(fx.subtotal, fx.bearer, fx.schedule);
    const exactMatch =
      out.platformFee === fx.expectedP &&
      out.processingFee === fx.expectedF &&
      out.total === fx.expectedT &&
      out.proceeds === fx.expectedProceeds &&
      out.rejected === fx.expectedRejected;
    check(`Fee fixture: ${fx.name}`, exactMatch);

    if (fx.bearer === "attendee") {
      const minimal =
        out.total - out.processingFee >= fx.subtotal &&
        out.total - ONE - processingFee(out.total - ONE, fx.schedule) < fx.subtotal;
      check(`Attendee minimality invariant: ${fx.name}`, minimal);
    }
  }

  const lowCapSchedule: FeeScheduleFixture = {
    rateBps: BigInt(150),
    flatMinor: BigInt(10000),
    waiverThresholdMinor: BigInt(250000),
    capMinor: BigInt(500),
  };
  const lowCapOut = computeBreakdown(BigInt(100000), "attendee", lowCapSchedule);
  check(
    "Attendee solver finds cap-before-waiver minimum in O(1)",
    lowCapOut.total === BigInt(100500) &&
      lowCapOut.processingFee === BigInt(500) &&
      lowCapOut.total - ONE - processingFee(lowCapOut.total - ONE, lowCapSchedule) <
        BigInt(100000)
  );

  const feeSpecDoc = readFileSync(feeSpecPath, "utf8");
  check(
    "Fee spec documents exact half-up formula, D1 caveat, ES2017 note, and tolerance",
    feeSpecDoc.includes("(2n * n + d) / (2n * d)") &&
      feeSpecDoc.includes("illustrative NGN test fixtures only") &&
      feeSpecDoc.includes("ES2017") &&
      feeSpecDoc.includes("abs(reportedFeeMinor - processingFeeMinor) > 1n")
  );

  const rateLimitDoc = readFileSync(rateLimitDocPath, "utf8");
  check(
    "Rate limit contract enforces server-only privileges and saturating counter",
    rateLimitDoc.includes("ENABLE ROW LEVEL SECURITY;") &&
      rateLimitDoc.includes(
        "REVOKE ALL PRIVILEGES ON TABLE public.rate_limits FROM PUBLIC, anon, authenticated;"
      ) &&
      rateLimitDoc.includes("GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer)") &&
      rateLimitDoc.includes("TO service_role;") &&
      rateLimitDoc.includes("LEAST(rl.request_count + 1, p_max_requests + 1)") &&
      rateLimitDoc.includes("idx_rate_limits_expires_at")
  );
  check(
    "Rate limit contract documents no raw IP storage, key format, and Day 3 checklists",
    rateLimitDoc.includes("No raw IP storage") &&
      rateLimitDoc.includes("<domain>:<action>:<scope>:<actor_id>:<window_seconds>s") &&
      rateLimitDoc.includes("feat/hardik-v2-w1-d3-rls-hardening") &&
      rateLimitDoc.includes("feat/favour-v2-w1-d3-host-view-flags")
  );

  const filesToCheckForEmDash = [
    providerPath,
    indexPath,
    feeSpecPath,
    rateLimitDocPath,
    planDocPath,
    contributingPath,
    readmePath,
    resolve(cwd, "scripts/v2-phase0/verify-w1-d3-contracts.ts"),
  ];
  const emDashViolations = filesToCheckForEmDash.filter((filePath) =>
    readFileSync(filePath, "utf8").includes("\u2014")
  );
  check(
    "Zero em dashes across V2 Week 1 Day 3 files",
    emDashViolations.length === 0,
    emDashViolations.join(", ") || undefined
  );

  const failed = results.filter((r) => !r.passed);
  console.log(`\nSummary: ${results.length - failed.length} passed, ${failed.length} failed.`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

runVerification().catch((error) => {
  console.error("Verification failed unexpectedly:", error);
  process.exit(1);
});
