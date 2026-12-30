import fs from "node:fs";
import path from "node:path";

function fail(message: string): never {
  throw new Error(message);
}

function read(relativePath: string): string {
  const absolutePath = path.resolve(process.cwd(), relativePath);
  if (!fs.existsSync(absolutePath)) fail(`Missing required file: ${relativePath}`);
  return fs.readFileSync(absolutePath, "utf8");
}

const enumMigration = read("supabase/migrations/20261230090000_add_check_in_organizer_role.sql");
const roleMigration = read("supabase/migrations/20261230090100_role_permissions.sql");
const rlsMigration = read("supabase/migrations/20261230090200_harden_v2_rls_and_rate_limits.sql");

if (!enumMigration.includes("ALTER TYPE public.organizer_role ADD VALUE IF NOT EXISTS 'check_in'")) {
  fail("check_in enum migration is missing or not isolated");
}

if (enumMigration.includes("role_permissions") || enumMigration.includes("has_event_permission")) {
  fail("check_in enum migration references permission objects");
}

const requiredPermissions = [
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
];

for (const permission of requiredPermissions) {
  if (!roleMigration.includes(`'${permission}'`)) {
    fail(`Missing role permission seed: ${permission}`);
  }
}

if (!roleMigration.includes("CREATE OR REPLACE FUNCTION public.has_event_permission")) {
  fail("has_event_permission is missing");
}

if (!roleMigration.includes("p_permission text") || !roleMigration.includes("p_event_id uuid")) {
  fail("has_event_permission signature is missing fail-closed parameters");
}

if (!rlsMigration.includes('DROP POLICY IF EXISTS "Public can view event organizers"')) {
  fail("Public event_organizers policy is not removed");
}

if (!rlsMigration.includes("public.public_event_organizers")) {
  fail("Restricted public event organizers view is missing");
}

for (const protectedState of ["ticket_holder", "ticketed", "attended"]) {
  if (!rlsMigration.includes(protectedState)) {
    fail(`${protectedState} is missing from the migration audit`);
  }
}

if (!rlsMigration.includes("status IN ('attending', 'registered')")) {
  fail("ordinary authenticated INSERT states are not restricted");
}

if (!rlsMigration.includes("CREATE TABLE IF NOT EXISTS public.rate_limits")) {
  fail("rate_limits table is missing");
}

if (!rlsMigration.includes("CREATE OR REPLACE FUNCTION public.consume_rate_limit")) {
  fail("consume_rate_limit RPC is missing");
}

if (!rlsMigration.includes("FROM PUBLIC, anon, authenticated")) {
  fail("rate-limit or view privileges are not revoked correctly");
}

console.log("[PASS] Hardik Phase 0 RLS audit migration structure verified");
