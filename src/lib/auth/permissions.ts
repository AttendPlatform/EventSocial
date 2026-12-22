import type {
  EventOrganizerRole,
  EventPermission,
  EventPermissionDefinition,
  PermissionDeltaKind,
  RoleAccessDiffReport,
  RoleAccessDiffRow,
  RoleCapabilityDelta,
  RolePermissionEntry,
} from "../../types/permissions";

export const EVENT_ORGANIZER_ROLES = [
  "owner",
  "organizer",
  "manager",
  "moderator",
  "check_in",
] as const satisfies readonly EventOrganizerRole[];

export const EVENT_PERMISSIONS = [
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
] as const satisfies readonly EventPermission[];

export const EVENT_PERMISSION_DEFINITIONS = [
  {
    permission: "edit_event_settings",
    capability: "Edit full event settings including schedule, venue, refund policy, and cancellation",
    scope: "full",
    roles: ["owner", "organizer"],
    adminAllowed: true,
    existedInV1UniformDashboard: true,
  },
  {
    permission: "edit_event_settings_limited",
    capability: "Edit non-financial and non-destructive event settings",
    scope: "limited",
    roles: ["owner", "organizer", "manager"],
    adminAllowed: true,
    existedInV1UniformDashboard: false,
  },
  {
    permission: "configure_tickets",
    capability: "Configure ticket types, prices, quantities, and sale windows",
    scope: "full",
    roles: ["owner", "organizer"],
    adminAllowed: true,
    existedInV1UniformDashboard: false,
  },
  {
    permission: "view_financials",
    capability: "View sales, fees, refunds, proceeds, and settlement details",
    scope: "full",
    roles: ["owner"],
    adminAllowed: true,
    existedInV1UniformDashboard: false,
  },
  {
    permission: "request_refund",
    capability: "Initiate an organizer-side refund request",
    scope: "full",
    roles: ["owner"],
    adminAllowed: true,
    existedInV1UniformDashboard: false,
  },
  {
    permission: "approve_refund",
    capability: "Approve or reject refund requests",
    scope: "approve",
    roles: ["owner", "organizer"],
    adminAllowed: true,
    existedInV1UniformDashboard: false,
  },
  {
    permission: "view_participants",
    capability: "View the full event participant roster",
    scope: "full",
    roles: ["owner", "organizer", "manager", "moderator"],
    adminAllowed: true,
    existedInV1UniformDashboard: true,
  },
  {
    permission: "view_ticket_holders_minimal",
    capability: "View event ticket holder verification fields only",
    scope: "ticket_holders_minimal",
    roles: ["owner", "organizer", "manager", "moderator", "check_in"],
    adminAllowed: true,
    existedInV1UniformDashboard: false,
  },
  {
    permission: "export_participants",
    capability: "Export event participant rosters via audit-logged server CSV",
    scope: "full",
    roles: ["owner", "organizer"],
    adminAllowed: true,
    existedInV1UniformDashboard: true,
  },
  {
    permission: "send_announcements",
    capability: "Send event-scoped announcements through the notification engine",
    scope: "full",
    roles: ["owner", "organizer", "manager"],
    adminAllowed: true,
    existedInV1UniformDashboard: false,
  },
  {
    permission: "moderate_campaigns",
    capability: "Moderate campaigns linked to the event",
    scope: "full",
    roles: ["owner", "organizer", "manager", "moderator"],
    adminAllowed: true,
    existedInV1UniformDashboard: true,
  },
  {
    permission: "check_in_tickets",
    capability: "Verify and check in tickets for the event",
    scope: "full",
    roles: ["owner", "organizer", "manager", "check_in"],
    adminAllowed: true,
    existedInV1UniformDashboard: false,
  },
  {
    permission: "manage_staff",
    capability: "Add, update role, and remove event staff",
    scope: "full",
    roles: ["owner"],
    adminAllowed: true,
    existedInV1UniformDashboard: false,
  },
] as const satisfies readonly EventPermissionDefinition[];

const ROLE_SET = new Set<string>(EVENT_ORGANIZER_ROLES);
const PERMISSION_SET = new Set<string>(EVENT_PERMISSIONS);

const V1_EXISTING_ROLES = new Set<EventOrganizerRole>([
  "owner",
  "organizer",
  "manager",
  "moderator",
]);

const ROLE_PERMISSION_MAP = new Map<EventOrganizerRole, ReadonlySet<EventPermission>>(
  EVENT_ORGANIZER_ROLES.map((role) => [
    role,
    new Set<EventPermission>(
      EVENT_PERMISSION_DEFINITIONS.filter((def) =>
        (def.roles as readonly EventOrganizerRole[]).includes(role)
      ).map((def) => def.permission)
    ),
  ])
);

const PERMISSION_ROLE_MAP = new Map<EventPermission, ReadonlySet<EventOrganizerRole>>(
  EVENT_PERMISSION_DEFINITIONS.map((def) => [
    def.permission,
    new Set<EventOrganizerRole>(def.roles),
  ])
);

export function isEventOrganizerRole(value: string): value is EventOrganizerRole {
  return ROLE_SET.has(value);
}

export function isEventPermission(value: string): value is EventPermission {
  return PERMISSION_SET.has(value);
}

export function hasRolePermission(
  role: string | null | undefined,
  permission: string | null | undefined
): boolean {
  if (!role || !permission) return false;
  if (!isEventOrganizerRole(role) || !isEventPermission(permission)) return false;
  return ROLE_PERMISSION_MAP.get(role)?.has(permission) ?? false;
}

export function getPermissionsForRole(
  role: EventOrganizerRole
): readonly EventPermission[] {
  const permissions = ROLE_PERMISSION_MAP.get(role);
  return permissions ? Array.from(permissions) : [];
}

export function getRolesWithPermission(
  permission: EventPermission
): readonly EventOrganizerRole[] {
  const roles = PERMISSION_ROLE_MAP.get(permission);
  return roles ? Array.from(roles) : [];
}

export function getRolePermissionSeedEntries(): readonly RolePermissionEntry[] {
  const entries: RolePermissionEntry[] = [];
  for (const def of EVENT_PERMISSION_DEFINITIONS) {
    for (const role of def.roles) {
      entries.push({
        role,
        permission: def.permission,
        scope: def.scope,
        description: def.capability,
      });
    }
  }
  return entries;
}

function classifyDelta(v1Allowed: boolean, v2Allowed: boolean): PermissionDeltaKind | null {
  if (v1Allowed && v2Allowed) return "unchanged";
  if (v1Allowed && !v2Allowed) return "shrunk";
  if (!v1Allowed && v2Allowed) return "new";
  return null;
}

export interface RoleAccessDiffInput {
  environment: string;
  snapshotAt: string;
  migrationVersion: string;
  roleCounts: Partial<Record<EventOrganizerRole, number>>;
}

export function buildRoleAccessDiffReport(
  input: RoleAccessDiffInput
): RoleAccessDiffReport {
  for (const key of Object.keys(input.roleCounts)) {
    if (!isEventOrganizerRole(key)) {
      throw new RangeError(`Unknown organizer role in roleCounts: "${key}"`);
    }
  }

  const roles: RoleAccessDiffRow[] = [];
  let totalOrganizerRows = 0;
  let totalShrunkRows = 0;

  for (const role of EVENT_ORGANIZER_ROLES) {
    const rawCount = input.roleCounts[role] ?? 0;
    if (!Number.isSafeInteger(rawCount) || rawCount < 0) {
      throw new RangeError(`Invalid organizer row count for role "${role}": ${rawCount}`);
    }

    const v2PermissionSet = ROLE_PERMISSION_MAP.get(role);
    const v2Permissions: EventPermission[] = [];
    const shrunkPermissions: EventPermission[] = [];
    const expandedPermissions: EventPermission[] = [];
    const unchangedPermissions: EventPermission[] = [];
    const newPermissions: EventPermission[] = [];
    const deltas: RoleCapabilityDelta[] = [];

    const existedInV1 = V1_EXISTING_ROLES.has(role);

    for (const def of EVENT_PERMISSION_DEFINITIONS) {
      const v1Allowed = existedInV1 && def.existedInV1UniformDashboard;
      const v2Allowed = v2PermissionSet?.has(def.permission) ?? false;
      if (v2Allowed) {
        v2Permissions.push(def.permission);
      }

      const delta = classifyDelta(v1Allowed, v2Allowed);
      if (!delta) continue;

      deltas.push({
        permission: def.permission,
        v1Allowed,
        v2Allowed,
        delta,
      });

      if (delta === "shrunk") shrunkPermissions.push(def.permission);
      else if (delta === "unchanged") unchangedPermissions.push(def.permission);
      else if (delta === "new") newPermissions.push(def.permission);
      else if (delta === "expanded") expandedPermissions.push(def.permission);
    }

    totalOrganizerRows += rawCount;
    if (shrunkPermissions.length > 0) {
      totalShrunkRows += rawCount;
    }

    roles.push({
      role,
      rowCount: rawCount,
      v2Permissions,
      shrunkPermissions,
      expandedPermissions,
      unchangedPermissions,
      newPermissions,
      deltas,
    });
  }

  return {
    environment: input.environment,
    snapshotAt: input.snapshotAt,
    migrationVersion: input.migrationVersion,
    totalOrganizerRows,
    totalShrunkRows,
    roles,
  };
}

export function formatRoleAccessDiffMarkdown(report: RoleAccessDiffReport): string {
  const lines: string[] = [
    "# Role Access Migration Diff Report",
    "",
    `- **Environment**: ${report.environment}`,
    `- **Snapshot At**: ${report.snapshotAt}`,
    `- **Migration Version**: ${report.migrationVersion}`,
    `- **Total Organizer Rows**: ${report.totalOrganizerRows}`,
    `- **Rows With Shrunk V1 Dashboard Access**: ${report.totalShrunkRows}`,
    "",
    "## Summary by Role",
    "",
    "| Role | Rows | V2 Grants | Unchanged | Shrunk | New |",
    "| :-- | --: | --: | --: | :-- | --: |",
  ];

  for (const row of report.roles) {
    const shrunkCell =
      row.shrunkPermissions.length > 0 ? row.shrunkPermissions.join(", ") : "none";
    lines.push(
      `| \`${row.role}\` | ${row.rowCount} | ${row.v2Permissions.length} | ${row.unchangedPermissions.length} | ${shrunkCell} | ${row.newPermissions.length} |`
    );
  }

  return lines.join("\n");
}
