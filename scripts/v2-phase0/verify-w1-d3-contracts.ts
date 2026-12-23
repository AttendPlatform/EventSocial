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

const results: CheckResult[] = [];

function check(name: string, condition: boolean, details?: string) {
  results.push({ name, passed: condition, details });
  const symbol = condition ? "PASS" : "FAIL";
  console.log(`[${symbol}] ${name}${details ? ` (${details})` : ""}`);
}

function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (2n * numerator + denominator) / (2n * denominator);
}

function ceilDiv(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator - 1n) / denominator;
}

function processingFee(total: bigint, schedule: FeeScheduleFixture): bigint {
  const pct = roundHalfUp(total * schedule.rateBps, 10000n);
  const flat = total >= schedule.waiverThresholdMinor ? schedule.flatMinor : 0n;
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
  platformBps = 200n
) {
  const platformFee = roundHalfUp(subtotal * platformBps, 10000n);
  if (bearer === "organizer") {
    const fee = processingFee(subtotal, schedule);
    const proceeds = subtotal - platformFee - fee;
    return {
      total: subtotal,
      platformFee,
      processingFee: fee,
      proceeds,
      rejected: proceeds <= 0n,
    };
  }

  const candidates: bigint[] = [];
  const tNoFlat = ceilDiv(subtotal * 10000n, 10000n - schedule.rateBps);
  if (
    tNoFlat < schedule.waiverThresholdMinor &&
    tNoFlat - processingFee(tNoFlat, schedule) >= subtotal
  ) {
    candidates.push(tNoFlat);
  }

  const tFlat = ceilDiv((subtotal + schedule.flatMinor) * 10000n, 10000n - schedule.rateBps);
  if (tFlat - processingFee(tFlat, schedule) >= subtotal) {
    candidates.push(tFlat);
  }

  if (schedule.capMinor !== null) {
    candidates.push(subtotal + schedule.capMinor);
  }

  let total = candidates.reduce((min, val) => (val < min ? val : min));
  while (total - processingFee(total, schedule) < subtotal) {
    total += 1n;
  }
  while (total > subtotal && total - 1n - processingFee(total - 1n, schedule) >= subtotal) {
    total -= 1n;
  }

  const fee = processingFee(total, schedule);
  const proceeds = subtotal - platformFee;
  return {
    total,
    platformFee,
    processingFee: fee,
    proceeds,
    rejected: proceeds <= 0n,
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
    cause: new Error("socket hang up"),
  });

  check(
    "PaymentProviderError defaults retryable correctly by code",
    retryableErr.retryable === true &&
      retryableErr.statusCode === 429 &&
      nonRetryableErr.retryable === false &&
      nonRetryableErr.statusCode === null &&
      overrideErr.retryable === false &&
      overrideErr.cause instanceof Error
  );

  check(
    "roundHalfUp handles both even and odd denominators accurately",
    roundHalfUp(1n, 2n) === 1n &&
      roundHalfUp(2n, 4n) === 1n &&
      roundHalfUp(3n, 2n) === 2n &&
      roundHalfUp(5n, 3n) === 2n &&
      roundHalfUp(4n, 3n) === 1n &&
      roundHalfUp(10025n * 200n, 10000n) === 201n
  );

  const ngnSchedule: FeeScheduleFixture = {
    rateBps: 150n,
    flatMinor: 10000n,
    waiverThresholdMinor: 250000n,
    capMinor: 200000n,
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
      subtotal: 100000n,
      bearer: "organizer",
      schedule: ngnSchedule,
      expectedP: 2000n,
      expectedF: 1500n,
      expectedT: 100000n,
      expectedProceeds: 96500n,
      expectedRejected: false,
    },
    {
      name: "NGN below waiver (attendee)",
      subtotal: 100000n,
      bearer: "attendee",
      schedule: ngnSchedule,
      expectedP: 2000n,
      expectedF: 1523n,
      expectedT: 101523n,
      expectedProceeds: 98000n,
      expectedRejected: false,
    },
    {
      name: "NGN near waiver crossing (attendee)",
      subtotal: 249000n,
      bearer: "attendee",
      schedule: ngnSchedule,
      expectedP: 4980n,
      expectedF: 13944n,
      expectedT: 262944n,
      expectedProceeds: 244020n,
      expectedRejected: false,
    },
    {
      name: "NGN at waiver (organizer)",
      subtotal: 250000n,
      bearer: "organizer",
      schedule: ngnSchedule,
      expectedP: 5000n,
      expectedF: 13750n,
      expectedT: 250000n,
      expectedProceeds: 231250n,
      expectedRejected: false,
    },
    {
      name: "NGN at waiver (attendee)",
      subtotal: 250000n,
      bearer: "attendee",
      schedule: ngnSchedule,
      expectedP: 5000n,
      expectedF: 13959n,
      expectedT: 263959n,
      expectedProceeds: 245000n,
      expectedRejected: false,
    },
    {
      name: "NGN standard (organizer)",
      subtotal: 500000n,
      bearer: "organizer",
      schedule: ngnSchedule,
      expectedP: 10000n,
      expectedF: 17500n,
      expectedT: 500000n,
      expectedProceeds: 472500n,
      expectedRejected: false,
    },
    {
      name: "NGN standard (attendee)",
      subtotal: 500000n,
      bearer: "attendee",
      schedule: ngnSchedule,
      expectedP: 10000n,
      expectedF: 17766n,
      expectedT: 517766n,
      expectedProceeds: 490000n,
      expectedRejected: false,
    },
    {
      name: "NGN capped (organizer)",
      subtotal: 20000000n,
      bearer: "organizer",
      schedule: ngnSchedule,
      expectedP: 400000n,
      expectedF: 200000n,
      expectedT: 20000000n,
      expectedProceeds: 19400000n,
      expectedRejected: false,
    },
    {
      name: "NGN capped (attendee)",
      subtotal: 20000000n,
      bearer: "attendee",
      schedule: ngnSchedule,
      expectedP: 400000n,
      expectedF: 200000n,
      expectedT: 20200000n,
      expectedProceeds: 19600000n,
      expectedRejected: false,
    },
    {
      name: "NGN half-up rounding (organizer)",
      subtotal: 10025n,
      bearer: "organizer",
      schedule: ngnSchedule,
      expectedP: 201n,
      expectedF: 150n,
      expectedT: 10025n,
      expectedProceeds: 9674n,
      expectedRejected: false,
    },
    {
      name: "NGN tiny non-positive guard (organizer)",
      subtotal: 100n,
      bearer: "organizer",
      schedule: { ...ngnSchedule, waiverThresholdMinor: 0n },
      expectedP: 2n,
      expectedF: 10002n,
      expectedT: 100n,
      expectedProceeds: -9904n,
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
        out.total - 1n - processingFee(out.total - 1n, fx.schedule) < fx.subtotal;
      check(`Attendee minimality invariant: ${fx.name}`, minimal);
    }
  }

  const lowCapSchedule: FeeScheduleFixture = {
    rateBps: 150n,
    flatMinor: 10000n,
    waiverThresholdMinor: 250000n,
    capMinor: 500n,
  };
  const lowCapOut = computeBreakdown(100000n, "attendee", lowCapSchedule);
  check(
    "Attendee solver finds cap-before-waiver minimum in O(1)",
    lowCapOut.total === 100500n &&
      lowCapOut.processingFee === 500n &&
      lowCapOut.total - 1n - processingFee(lowCapOut.total - 1n, lowCapSchedule) < 100000n
  );

  const feeSpecDoc = readFileSync(feeSpecPath, "utf8");
  check(
    "Fee spec documents exact half-up formula, D1 caveat, and reconciliation tolerance",
    feeSpecDoc.includes("(2n * n + d) / (2n * d)") &&
      feeSpecDoc.includes("illustrative NGN test fixtures only") &&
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
