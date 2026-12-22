import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type * as PermissionsModule from "../../src/lib/auth/permissions";
import type { EventOrganizerRole, EventPermission } from "../../src/types/permissions";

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

const EXPECTED_MATRIX: Record<EventOrganizerRole, readonly EventPermission[]> = {
  owner: [
    "edit_event_settings",
    "edit_event_settings_limited",
    "configure_tickets",
    "view_financials",
    "request_refund",
    "approve_refund",
    "view_participants",
    "view_ticket_holders_minimal",
    "export_participants",
    "send_announcements",
    "moderate_campaigns",
    "check_in_tickets",
    "manage_staff",
  ],
  organizer: [
    "edit_event_settings",
    "edit_event_settings_limited",
    "configure_tickets",
    "approve_refund",
    "view_participants",
    "view_ticket_holders_minimal",
    "export_participants",
    "send_announcements",
    "moderate_campaigns",
    "check_in_tickets",
  ],
  manager: [
    "edit_event_settings_limited",
    "view_participants",
    "view_ticket_holders_minimal",
    "send_announcements",
    "moderate_campaigns",
    "check_in_tickets",
  ],
  moderator: [
    "view_participants",
    "view_ticket_holders_minimal",
    "moderate_campaigns",
  ],
  check_in: [
    "view_ticket_holders_minimal",
    "check_in_tickets",
  ],
};

async function runVerification() {
  const cwd = process.cwd();
  const typesPath = resolve(cwd, "src/types/permissions.ts");
  const typesIndexPath = resolve(cwd, "src/types/index.ts");
  const helperPath = resolve(cwd, "src/lib/auth/permissions.ts");
  const contractDocPath = resolve(cwd, "docs/v2_permission_contract.md");
  const planDocPath = resolve(cwd, "docs/v2_implementation_plan.md");

  check("src/types/permissions.ts exists", existsSync(typesPath));
  check("src/lib/auth/permissions.ts exists", existsSync(helperPath));
  check("docs/v2_permission_contract.md exists", existsSync(contractDocPath));

  const typesIndexContent = readFileSync(typesIndexPath, "utf8");
  check(
    "src/types/index.ts re-exports permissions",
    typesIndexContent.includes('export * from "./permissions";')
  );

  const permissions = (await import(
    new URL("../../src/lib/auth/permissions.ts", import.meta.url).href
  )) as typeof PermissionsModule;

  const {
    EVENT_ORGANIZER_ROLES,
    EVENT_PERMISSIONS,
    EVENT_PERMISSION_DEFINITIONS,
    isEventOrganizerRole,
    isEventPermission,
    hasRolePermission,
    getPermissionsForRole,
    getRolesWithPermission,
    getRolePermissionSeedEntries,
    buildRoleAccessDiffReport,
    formatRoleAccessDiffMarkdown,
  } = permissions;

  check("Defines exactly 5 organizer roles", EVENT_ORGANIZER_ROLES.length === 5);
  check("Defines exactly 13 atomic permissions", EVENT_PERMISSIONS.length === 13);
  check(
    "Permission definitions match EVENT_PERMISSIONS count",
    EVENT_PERMISSION_DEFINITIONS.length === EVENT_PERMISSIONS.length
  );

  for (const role of EVENT_ORGANIZER_ROLES) {
    const expected = new Set<EventPermission>(EXPECTED_MATRIX[role]);
    let allCellsMatch = true;
    const mismatches: string[] = [];

    for (const permission of EVENT_PERMISSIONS) {
      const actual = hasRolePermission(role, permission);
      const want = expected.has(permission);
      if (actual !== want) {
        allCellsMatch = false;
        mismatches.push(`${permission}: expected=${want} actual=${actual}`);
      }
    }

    check(
      `Matrix matches Section 8.4 for role "${role}"`,
      allCellsMatch,
      mismatches.join(", ") || undefined
    );
    check(
      `getPermissionsForRole("${role}") matches expected count`,
      getPermissionsForRole(role).length === expected.size
    );
  }

  const seedEntries = getRolePermissionSeedEntries();
  const seedKeys = new Set(seedEntries.map((entry) => `${entry.role}:${entry.permission}`));
  check("Seed entries contain exactly 34 rows", seedEntries.length === 34);
  check("Seed entries have no duplicate (role, permission) pairs", seedKeys.size === 34);

  check(
    "check_in cannot access financials, participants, export, or staff",
    !hasRolePermission("check_in", "view_financials") &&
      !hasRolePermission("check_in", "view_participants") &&
      !hasRolePermission("check_in", "export_participants") &&
      !hasRolePermission("check_in", "manage_staff") &&
      !hasRolePermission("check_in", "edit_event_settings") &&
      !hasRolePermission("check_in", "edit_event_settings_limited") &&
      !hasRolePermission("check_in", "approve_refund") &&
      !hasRolePermission("check_in", "request_refund") &&
      !hasRolePermission("check_in", "configure_tickets") &&
      !hasRolePermission("check_in", "send_announcements") &&
      !hasRolePermission("check_in", "moderate_campaigns")
  );

  check(
    "Only owner holds view_financials, request_refund, and manage_staff",
    getRolesWithPermission("view_financials").join(",") === "owner" &&
      getRolesWithPermission("request_refund").join(",") === "owner" &&
      getRolesWithPermission("manage_staff").join(",") === "owner"
  );

  const editFullRoles = getRolesWithPermission("edit_event_settings");
  check(
    "Every role with edit_event_settings also holds edit_event_settings_limited",
    editFullRoles.every((role) => hasRolePermission(role, "edit_event_settings_limited"))
  );

  const fullParticipantsRoles = getRolesWithPermission("view_participants");
  check(
    "Every role with view_participants also holds view_ticket_holders_minimal",
    fullParticipantsRoles.every((role) =>
      hasRolePermission(role, "view_ticket_holders_minimal")
    )
  );

  const invalidInputs = [null, undefined, "", "   ", "unknown", "edit_event_settings ", "__proto__", "constructor", "toString"];
  check(
    "hasRolePermission fails closed on invalid inputs",
    invalidInputs.every(
      (bad) =>
        !hasRolePermission(bad, "view_participants") &&
        !hasRolePermission("owner", bad)
    )
  );
  check(
    "Type guards reject prototype and unknown values",
    !isEventOrganizerRole("__proto__") &&
      !isEventOrganizerRole("admin") &&
      !isEventPermission("constructor") &&
      !isEventPermission("edit_event_settings ")
  );

  const report = buildRoleAccessDiffReport({
    environment: "staging",
    snapshotAt: "2026-12-22T00:00:00Z",
    migrationVersion: "20261222120000",
    roleCounts: {
      owner: 12,
      organizer: 5,
      manager: 3,
      moderator: 2,
      check_in: 0,
    },
  });

  check("Diff report sums total organizer rows", report.totalOrganizerRows === 22);
  check("Diff report sums shrunk rows (manager + moderator)", report.totalShrunkRows === 5);

  const ownerRow = report.roles.find((r) => r.role === "owner");
  const organizerRow = report.roles.find((r) => r.role === "organizer");
  const managerRow = report.roles.find((r) => r.role === "manager");
  const moderatorRow = report.roles.find((r) => r.role === "moderator");
  const checkInRow = report.roles.find((r) => r.role === "check_in");

  check("owner has zero shrunk permissions", ownerRow?.shrunkPermissions.length === 0);
  check("organizer has zero shrunk permissions", organizerRow?.shrunkPermissions.length === 0);
  check(
    "manager reports shrunk edit_event_settings and export_participants",
    managerRow?.shrunkPermissions.join(",") === "edit_event_settings,export_participants"
  );
  check(
    "moderator reports shrunk edit_event_settings and export_participants",
    moderatorRow?.shrunkPermissions.join(",") === "edit_event_settings,export_participants"
  );
  check("check_in has zero shrunk permissions", checkInRow?.shrunkPermissions.length === 0);

  let threwOnNegative = false;
  try {
    buildRoleAccessDiffReport({
      environment: "test",
      snapshotAt: "2026-12-22T00:00:00Z",
      migrationVersion: "0",
      roleCounts: { owner: -1 },
    });
  } catch (err) {
    threwOnNegative = err instanceof RangeError;
  }
  check("buildRoleAccessDiffReport rejects negative row counts", threwOnNegative);

  let threwOnFloat = false;
  try {
    buildRoleAccessDiffReport({
      environment: "test",
      snapshotAt: "2026-12-22T00:00:00Z",
      migrationVersion: "0",
      roleCounts: { manager: 1.5 },
    });
  } catch (err) {
    threwOnFloat = err instanceof RangeError;
  }
  check("buildRoleAccessDiffReport rejects non-integer row counts", threwOnFloat);

  let threwOnUnsafeInt = false;
  try {
    buildRoleAccessDiffReport({
      environment: "test",
      snapshotAt: "2026-12-22T00:00:00Z",
      migrationVersion: "0",
      roleCounts: { owner: Number.MAX_SAFE_INTEGER + 1 },
    });
  } catch (err) {
    threwOnUnsafeInt = err instanceof RangeError;
  }
  check("buildRoleAccessDiffReport rejects unsafe integer row counts", threwOnUnsafeInt);

  let threwOnUnknownRole = false;
  try {
    buildRoleAccessDiffReport({
      environment: "test",
      snapshotAt: "2026-12-22T00:00:00Z",
      migrationVersion: "0",
      roleCounts: { legacy_admin: 1 } as unknown as Partial<Record<EventOrganizerRole, number>>,
    });
  } catch (err) {
    threwOnUnknownRole = err instanceof RangeError;
  }
  check("buildRoleAccessDiffReport rejects unknown role keys", threwOnUnknownRole);

  const markdown = formatRoleAccessDiffMarkdown(report);
  check(
    "Formatted diff markdown includes metadata and all 5 roles",
    markdown.includes("**Total Organizer Rows**: 22") &&
      markdown.includes("**Rows With Shrunk V1 Dashboard Access**: 5") &&
      EVENT_ORGANIZER_ROLES.every((role) => markdown.includes(`| \`${role}\` |`))
  );

  const contractDoc = readFileSync(contractDocPath, "utf8");
  check(
    "Contract doc mandates isolated ALTER TYPE migration",
    contractDoc.includes("ALTER TYPE public.organizer_role ADD VALUE IF NOT EXISTS 'check_in';") &&
      contractDoc.includes("two separate timestamp-ordered migration files")
  );
  check(
    "Contract doc includes fail-closed SECURITY DEFINER and GRANT rules",
    contractDoc.includes("SECURITY DEFINER") &&
      contractDoc.includes("SET search_path = public") &&
      contractDoc.includes("REVOKE ALL ON FUNCTION public.has_event_permission(uuid, text) FROM PUBLIC, anon;") &&
      contractDoc.includes("TO authenticated") &&
      contractDoc.includes("p_user_id")
  );
  check(
    "Contract doc includes all 5 read-only SQL diff queries",
    contractDoc.includes("creators_missing_organizer_row") &&
      contractDoc.includes("creators_with_non_owner_role") &&
      contractDoc.includes("unmapped_organizer_rows")
  );

  const filesToCheckForEmDash = [
    typesPath,
    typesIndexPath,
    helperPath,
    contractDocPath,
    planDocPath,
    resolve(cwd, "CONTRIBUTING.md"),
    resolve(cwd, "README.md"),
    resolve(cwd, "scripts/v2-phase0/verify-w1-d2-permissions.ts"),
  ];
  const emDashViolations = filesToCheckForEmDash.filter((filePath) =>
    readFileSync(filePath, "utf8").includes("\u2014")
  );
  check(
    "Zero em dashes across V2 Week 1 Day 2 files",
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
