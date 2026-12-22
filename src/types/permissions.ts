export type EventOrganizerRole =
  | "owner"
  | "organizer"
  | "manager"
  | "moderator"
  | "check_in";

export type EventPermission =
  | "edit_event_settings"
  | "edit_event_settings_limited"
  | "configure_tickets"
  | "view_financials"
  | "request_refund"
  | "approve_refund"
  | "view_participants"
  | "view_ticket_holders_minimal"
  | "export_participants"
  | "send_announcements"
  | "moderate_campaigns"
  | "check_in_tickets"
  | "manage_staff";

export type EventPermissionScope =
  | "full"
  | "limited"
  | "approve"
  | "ticket_holders_minimal";

export interface EventPermissionDefinition {
  permission: EventPermission;
  capability: string;
  scope: EventPermissionScope;
  roles: readonly EventOrganizerRole[];
  adminAllowed: boolean;
  existedInV1UniformDashboard: boolean;
}

export interface RolePermissionEntry {
  role: EventOrganizerRole;
  permission: EventPermission;
  scope: EventPermissionScope;
  description: string;
}

export type PermissionDeltaKind = "unchanged" | "expanded" | "shrunk" | "new";

export interface RoleCapabilityDelta {
  permission: EventPermission;
  v1Allowed: boolean;
  v2Allowed: boolean;
  delta: PermissionDeltaKind;
}

export interface RoleAccessDiffRow {
  role: EventOrganizerRole;
  rowCount: number;
  v2Permissions: readonly EventPermission[];
  shrunkPermissions: readonly EventPermission[];
  expandedPermissions: readonly EventPermission[];
  unchangedPermissions: readonly EventPermission[];
  newPermissions: readonly EventPermission[];
  deltas: readonly RoleCapabilityDelta[];
}

export interface RoleAccessDiffReport {
  environment: string;
  snapshotAt: string;
  migrationVersion: string;
  totalOrganizerRows: number;
  totalShrunkRows: number;
  roles: readonly RoleAccessDiffRow[];
}
