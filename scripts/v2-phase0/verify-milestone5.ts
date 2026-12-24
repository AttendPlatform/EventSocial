import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type * as PermissionsModule from "../../src/lib/auth/permissions";
import type * as ProviderModule from "../../src/lib/payments/provider";
import type { EventOrganizerRole } from "../../src/types/permissions";

interface CheckResult {
  name: string;
  passed: boolean;
  details?: string;
}

const results: CheckResult[] = [];

function check(name: string, condition: boolean, details?: string) {
  results.push({ name, passed: condition, details });
  const symbol = condition ? "PASS" : "FAIL";
  console.log(`[${symbol}] ${name}${details ? ` (${details})` : ""}`);
}

function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".next") continue;
    const fullPath = join(dir, entry);
    const info = statSync(fullPath);
    if (info.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry)) {
      files.push(fullPath);
    }
  }
  return files;
}

async function runMilestone5Verification() {
  console.log("\n=============================================================");
  console.log("EventSocial V2 Milestone 5 Verification (Phase 0)");
  console.log("Scope: Audit Docs, Permissions, Payment/Rate-Limit Contracts");
  console.log("=============================================================\n");

  const cwd = process.cwd();

  const phase0Docs = [
    "docs/v2_phase0_audit.md",
    "docs/v2_paystack_inquiry_d1.md",
    "docs/v2_permission_contract.md",
    "docs/v2_fee_rounding_spec.md",
    "docs/v2_rate_limits_contract.md",
    "docs/v2_expiry_scheduler_decision.md",
    "docs/v2_phase0_exit_report.md",
  ];

  for (const relPath of phase0Docs) {
    check(`Phase 0 doc exists: ${relPath}`, existsSync(resolve(cwd, relPath)));
  }

  const permissionsTypesPath = resolve(cwd, "src/types/permissions.ts");
  const typesIndexPath = resolve(cwd, "src/types/index.ts");
  const permissionsLibPath = resolve(cwd, "src/lib/auth/permissions.ts");
  const providerPath = resolve(cwd, "src/lib/payments/provider.ts");
  const paymentsIndexPath = resolve(cwd, "src/lib/payments/index.ts");

  check("Permission and payment contract files exist", existsSync(permissionsTypesPath) && existsSync(permissionsLibPath) && existsSync(providerPath) && existsSync(paymentsIndexPath));
  check(
    "src/types/index.ts exports permissions contract",
    readFileSync(typesIndexPath, "utf8").includes('export * from "./permissions";')
  );
  check(
    "src/lib/payments/index.ts exports PaymentProviderError",
    readFileSync(paymentsIndexPath, "utf8").includes('export { PaymentProviderError } from "./provider";')
  );

  const permissions = (await import(
    new URL("../../src/lib/auth/permissions.ts", import.meta.url).href
  )) as typeof PermissionsModule;

  const seedEntries = permissions.getRolePermissionSeedEntries();
  const uniqueSeedKeys = new Set(seedEntries.map((e) => `${e.role}:${e.permission}`));
  check(
    "Permission matrix holds 5 roles, 13 permissions, and 34 unique seed rows",
    permissions.EVENT_ORGANIZER_ROLES.length === 5 &&
      permissions.EVENT_PERMISSIONS.length === 13 &&
      seedEntries.length === 34 &&
      uniqueSeedKeys.size === 34
  );
  check(
    "check_in is isolated from financials, full participants, export, and staff",
    permissions.hasRolePermission("check_in", "check_in_tickets") &&
      permissions.hasRolePermission("check_in", "view_ticket_holders_minimal") &&
      !permissions.hasRolePermission("check_in", "view_financials") &&
      !permissions.hasRolePermission("check_in", "view_participants") &&
      !permissions.hasRolePermission("check_in", "export_participants") &&
      !permissions.hasRolePermission("check_in", "manage_staff")
  );
  check(
    "hasRolePermission fails closed on null, unknown, and prototype keys",
    !permissions.hasRolePermission(null, "view_participants") &&
      !permissions.hasRolePermission("__proto__", "view_participants") &&
      !permissions.hasRolePermission("owner", "unknown_permission")
  );

  let rejectedUnknownRole = false;
  try {
    permissions.buildRoleAccessDiffReport({
      environment: "ci",
      snapshotAt: "2026-12-24T00:00:00Z",
      migrationVersion: "0",
      roleCounts: { ghost: 1 } as unknown as Partial<Record<EventOrganizerRole, number>>,
    });
  } catch (err) {
    rejectedUnknownRole = err instanceof RangeError;
  }
  let rejectedUnsafeInt = false;
  try {
    permissions.buildRoleAccessDiffReport({
      environment: "ci",
      snapshotAt: "2026-12-24T00:00:00Z",
      migrationVersion: "0",
      roleCounts: { owner: Number.MAX_SAFE_INTEGER + 1 },
    });
  } catch (err) {
    rejectedUnsafeInt = err instanceof RangeError;
  }
  check(
    "Role diff report rejects unknown roles and unsafe integer counts",
    rejectedUnknownRole && rejectedUnsafeInt
  );

  const { PaymentProviderError } = (await import(
    new URL("../../src/lib/payments/provider.ts", import.meta.url).href
  )) as typeof ProviderModule;

  const providerSource = readFileSync(providerPath, "utf8");
  const retryErr = new PaymentProviderError("paystack", "provider_unavailable", "down");
  const falsyCauseErr = new PaymentProviderError("paystack", "timeout", "timeout", {
    retryable: false,
    cause: 0,
  });
  check(
    "PaymentProvider contract enforces bigint minor units and all 4 methods",
    providerSource.includes("amountMinor: bigint;") &&
      providerSource.includes("initialize(input: InitializePaymentInput)") &&
      providerSource.includes("verify(reference: string)") &&
      providerSource.includes("refund(input: RefundPaymentInput)") &&
      providerSource.includes("verifyWebhookSignature(") &&
      retryErr.retryable === true &&
      falsyCauseErr.retryable === false &&
      falsyCauseErr.cause === 0
  );

  const schedulerDoc = readFileSync(resolve(cwd, "docs/v2_expiry_scheduler_decision.md"), "utf8");
  check(
    "Scheduler ADR chooses pg_cron, FOR UPDATE SKIP LOCKED, and read-time expiry",
    schedulerDoc.includes("pg_cron") &&
      schedulerDoc.includes("expire_stale_inventory_reservations") &&
      schedulerDoc.includes("FOR UPDATE SKIP LOCKED") &&
      schedulerDoc.includes("expires_at > timezone('utc'::text, now())") &&
      schedulerDoc.includes("CRON_SECRET")
  );

  const exitReport = readFileSync(resolve(cwd, "docs/v2_phase0_exit_report.md"), "utf8");
  check(
    "Phase 0 exit report records PRs #84/#85, pending items, drift, and Week 2 handoff",
    exitReport.includes("PR #84") &&
      exitReport.includes("PR #85") &&
      exitReport.includes("NEXT_PUBLIC_SUPABASE_ANON_KEY") &&
      exitReport.includes("src/types/dashboard.ts") &&
      exitReport.includes("ES2017") &&
      exitReport.includes("feat/v2-w2-payments-foundation")
  );

  const srcFiles = collectSourceFiles(resolve(cwd, "src"));
  const secretPattern = /NEXT_PUBLIC_(PAYSTACK|PAYMENT_SECRET|STRIPE_SECRET)/;
  const secretLeaks = srcFiles.filter((filePath) =>
    secretPattern.test(readFileSync(filePath, "utf8"))
  );
  check(
    "Zero NEXT_PUBLIC_ payment secrets found in src/",
    secretLeaks.length === 0,
    secretLeaks.join(", ") || `${srcFiles.length} files scanned`
  );

  const emDashTargets = [
    ...phase0Docs.map((relPath) => resolve(cwd, relPath)),
    permissionsTypesPath,
    typesIndexPath,
    permissionsLibPath,
    providerPath,
    paymentsIndexPath,
    resolve(cwd, "CONTRIBUTING.md"),
    resolve(cwd, "README.md"),
    resolve(cwd, "docs/v2_implementation_plan.md"),
    resolve(cwd, "scripts/v2-phase0/verify-w1-d2-permissions.ts"),
    resolve(cwd, "scripts/v2-phase0/verify-w1-d3-contracts.ts"),
    resolve(cwd, "scripts/v2-phase0/verify-milestone5.ts"),
  ];
  const emDashViolations = emDashTargets.filter((filePath) =>
    readFileSync(filePath, "utf8").includes("\u2014")
  );
  check(
    "Zero em dashes across Phase 0 docs, contracts, and verification scripts",
    emDashViolations.length === 0,
    emDashViolations.join(", ") || undefined
  );

  const failed = results.filter((r) => !r.passed);
  console.log("\n=============================================================");
  console.log(`Milestone 5 Checkpoint Summary: ${results.length - failed.length} passed, ${failed.length} failed`);
  console.log("=============================================================\n");
  if (failed.length > 0) {
    process.exit(1);
  }
}

runMilestone5Verification().catch((error) => {
  console.error("Milestone 5 verification failed unexpectedly:", error);
  process.exit(1);
});
