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
const permissionsSource = read("src/lib/auth/permissions.ts");

if (!enumMigration.includes("ALTER TYPE public.organizer_role ADD VALUE IF NOT EXISTS 'check_in'")) {
  fail("check_in enum migration is missing or not isolated");
}

if (enumMigration.includes("role_permissions") || enumMigration.includes("has_event_permission")) {
  fail("check_in enum migration references permission objects");
}

const expectedSeed: readonly [string, string][] = [
  ["owner", "edit_event_settings"], ["owner", "edit_event_settings_limited"], ["owner", "configure_tickets"],
  ["owner", "view_financials"], ["owner", "request_refund"], ["owner", "approve_refund"],
  ["owner", "view_participants"], ["owner", "view_ticket_holders_minimal"], ["owner", "export_participants"],
  ["owner", "send_announcements"], ["owner", "moderate_campaigns"], ["owner", "check_in_tickets"], ["owner", "manage_staff"],
  ["organizer", "edit_event_settings"], ["organizer", "edit_event_settings_limited"], ["organizer", "configure_tickets"],
  ["organizer", "approve_refund"], ["organizer", "view_participants"], ["organizer", "view_ticket_holders_minimal"],
  ["organizer", "export_participants"], ["organizer", "send_announcements"], ["organizer", "moderate_campaigns"], ["organizer", "check_in_tickets"],
  ["manager", "edit_event_settings_limited"], ["manager", "view_participants"], ["manager", "view_ticket_holders_minimal"],
  ["manager", "send_announcements"], ["manager", "moderate_campaigns"], ["manager", "check_in_tickets"],
  ["moderator", "view_participants"], ["moderator", "view_ticket_holders_minimal"], ["moderator", "moderate_campaigns"],
  ["check_in", "view_ticket_holders_minimal"], ["check_in", "check_in_tickets"],
];

if (expectedSeed.length !== 34) fail("Role seed contract must contain 34 rows");

for (const [role, permission] of expectedSeed) {
  if (!roleMigration.includes(`('${role}', '${permission}'`)) {
    fail(`Missing SQL role seed: ${role}/${permission}`);
  }
}

if (!permissionsSource.includes("getRolePermissionSeedEntries")) {
  fail("TypeScript role seed source is missing");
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

if (rlsMigration.includes("DROP VIEW IF EXISTS public.public_event_organizers CASCADE")) {
  fail("public_event_organizers view uses a CASCADE drop");
}

if (!rlsMigration.includes('DROP POLICY IF EXISTS "Users and event organizers can view participation records"')) {
  fail("Legacy full participant SELECT policy is not removed");
}

if (!rlsMigration.includes("public.has_event_permission(event_id, 'view_participants')")) {
  fail("Participant SELECT or organizer policy does not use view_participants");
}

if (!rlsMigration.includes("participation_type = 'attendee' AND status = 'attending'")) {
  fail("attendee type/status pairing is missing");
}

if (!rlsMigration.includes("participation_type = 'registrant' AND status = 'registered'")) {
  fail("registrant type/status pairing is missing");
}

if (!rlsMigration.includes("e.participation_model = 'free'")) {
  fail("free attendee participation model guard is missing");
}

if (!rlsMigration.includes("e.participation_model = 'registration'")) {
  fail("registration participation model guard is missing");
}

if (!rlsMigration.includes("NEW.user_id IS DISTINCT FROM OLD.user_id") ||
    !rlsMigration.includes("NEW.event_id IS DISTINCT FROM OLD.event_id") ||
    !rlsMigration.includes("trg_lock_event_participant_identity")) {
  fail("Participant identity immutability trigger is missing");
}

if (!rlsMigration.includes("CREATE TABLE IF NOT EXISTS public.rate_limits")) {
  fail("rate_limits table is missing");
}

if (!rlsMigration.includes("CREATE OR REPLACE FUNCTION public.consume_rate_limit")) {
  fail("consume_rate_limit RPC is missing");
}

if (!rlsMigration.includes("REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer)") ||
    !rlsMigration.includes("FROM PUBLIC, anon, authenticated;")) {
  fail("consume_rate_limit RPC privileges are not revoked correctly");
}

if (!rlsMigration.includes("GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer)") ||
    !rlsMigration.includes("TO service_role;")) {
  fail("consume_rate_limit is not granted only to service_role");
}

if (!rlsMigration.includes("REVOKE ALL PRIVILEGES ON TABLE public.rate_limits FROM PUBLIC, anon, authenticated")) {
  fail("rate_limits table privileges are not revoked correctly");
}

if (!rlsMigration.includes("p_key <> btrim(p_key)")) {
  fail("rate-limit keys do not reject surrounding whitespace");
}

console.log("[PASS] Hardik Phase 0 RLS audit migration structure verified");
