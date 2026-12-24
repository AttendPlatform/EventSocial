import "server-only";

import { requirePlatformAdmin } from "@/lib/auth/admin";
import { createServiceClient } from "@/lib/notifications/engine";
import {
  getPublicDisplayName,
  type ProfileNameSource,
} from "@/lib/utils/profile-names";
import type {
  AdminDashboardOverviewData,
  AdminEventCreationBucket,
  AdminEventStatus,
  AdminEventStatusBreakdownItem,
  AdminMonthlyActivityBucket,
  AdminOverviewStats,
  AdminRecentActivityItem,
  AdminRecentEventItem,
} from "@/types/admin";

const EVENT_STATUSES: readonly AdminEventStatus[] = [
  "published",
  "draft",
  "paused",
  "completed",
  "cancelled",
  "rejected",
  "archived",
];

const TREND_MONTH_COUNT = 12;
const RECENT_EVENTS_LIMIT = 6;
const RECENT_ADMIN_ACTIVITY_LIMIT = 4;
const DASHBOARD_LOAD_ERROR = "Unable to load admin dashboard data.";

const TREND_MONTH_LABEL_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: "UTC",
});
const TREND_MONTH_FULL_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

interface TrendWindow {
  key: string;
  label: string;
  fullLabel: string;
}

interface RecentEventRow {
  id: string;
  title: string;
  slug: string;
  status: AdminEventStatus;
  created_at: string;
  start_at: string;
  profiles: ProfileNameSource | ProfileNameSource[] | null;
}

interface AdminActivityRow {
  id: string;
  action: string;
  target_type: string;
  created_at: string;
}

interface AdminDashboardSummaryPayload {
  totals?: {
    users?: unknown;
    events?: unknown;
    campaigns?: unknown;
    participants?: unknown;
  };
  statusCounts?: Record<string, unknown>;
  monthly?: unknown;
}

interface MonthlyActivityRow {
  key?: unknown;
  users?: unknown;
  events?: unknown;
  campaigns?: unknown;
  participants?: unknown;
}

function readCount(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    console.error(`[admin-dashboard] Missing count value for ${label}`);
    throw new Error(DASHBOARD_LOAD_ERROR);
  }

  return value;
}

function buildTrendWindows(referenceDate: Date): TrendWindow[] {
  const year = referenceDate.getUTCFullYear();
  const month = referenceDate.getUTCMonth();
  const windows: TrendWindow[] = [];

  for (let offset = TREND_MONTH_COUNT - 1; offset >= 0; offset -= 1) {
    const start = new Date(Date.UTC(year, month - offset, 1));
    const key = `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}`;

    windows.push({
      key,
      label: TREND_MONTH_LABEL_FORMATTER.format(start),
      fullLabel: TREND_MONTH_FULL_FORMATTER.format(start),
    });
  }

  return windows;
}

function resolveOrganizerName(
  profile: ProfileNameSource | ProfileNameSource[] | null
): string {
  const record = Array.isArray(profile) ? profile[0] ?? null : profile;
  return getPublicDisplayName(record, null, "Unknown organizer");
}

function readMonthlyRows(payload: AdminDashboardSummaryPayload): Map<string, MonthlyActivityRow> {
  if (!Array.isArray(payload.monthly)) {
    console.error("[admin-dashboard] Missing monthly activity summary");
    throw new Error(DASHBOARD_LOAD_ERROR);
  }

  const rows = new Map<string, MonthlyActivityRow>();
  for (const row of payload.monthly as MonthlyActivityRow[]) {
    if (!row || typeof row.key !== "string") {
      console.error("[admin-dashboard] Invalid monthly activity summary row");
      throw new Error(DASHBOARD_LOAD_ERROR);
    }
    rows.set(row.key, row);
  }
  return rows;
}

export async function getAdminDashboardOverview(): Promise<AdminDashboardOverviewData> {
  const admin = await requirePlatformAdmin();

  // Platform-wide totals need reads across all events and profiles, which user-scoped RLS restricts, so this runs only after the platform admin check above.
  const supabase = createServiceClient();
  const trendWindows = buildTrendWindows(new Date());

  const [viewerProfileResult, summaryResult, recentEventsResult, adminActivityResult] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("display_name, full_name, name, username")
        .eq("id", admin.userId)
        .maybeSingle(),
      supabase.rpc("get_admin_dashboard_summary", { p_months: TREND_MONTH_COUNT }),
      supabase
        .from("events")
        .select(
          `
          id,
          title,
          slug,
          status,
          created_at,
          start_at,
          profiles!events_creator_id_fkey (
            display_name,
            full_name,
            name,
            username
          )
        `
        )
        .order("created_at", { ascending: false })
        .limit(RECENT_EVENTS_LIMIT),
      supabase
        .from("admin_audit_logs")
        .select("id, action, target_type, created_at")
        .order("created_at", { ascending: false })
        .limit(RECENT_ADMIN_ACTIVITY_LIMIT),
    ]);

  if (summaryResult.error) {
    console.error(
      `[admin-dashboard] Failed to load summary: ${summaryResult.error.message}`
    );
    throw new Error(DASHBOARD_LOAD_ERROR);
  }

  if (!summaryResult.data || typeof summaryResult.data !== "object" || Array.isArray(summaryResult.data)) {
    console.error("[admin-dashboard] Missing summary payload");
    throw new Error(DASHBOARD_LOAD_ERROR);
  }

  const summary = summaryResult.data as AdminDashboardSummaryPayload;
  const statusCountsRaw = summary.statusCounts;
  if (!statusCountsRaw || typeof statusCountsRaw !== "object" || Array.isArray(statusCountsRaw)) {
    console.error("[admin-dashboard] Missing status count summary");
    throw new Error(DASHBOARD_LOAD_ERROR);
  }

  const statusCounts = EVENT_STATUSES.map((status) => ({
    status,
    count: readCount(statusCountsRaw[status], `events with status ${status}`),
  }));
  const totalEvents = statusCounts.reduce((sum, item) => sum + item.count, 0);

  const statusBreakdown: AdminEventStatusBreakdownItem[] = statusCounts.map((item) => ({
    status: item.status,
    count: item.count,
    percentage: totalEvents > 0 ? Math.round((item.count / totalEvents) * 100) : 0,
  }));

  const monthlyRows = readMonthlyRows(summary);
  const monthlyActivity: AdminMonthlyActivityBucket[] = trendWindows.map((window) => {
    const row = monthlyRows.get(window.key);
    return {
      key: window.key,
      label: window.label,
      fullLabel: window.fullLabel,
      users: readCount(row?.users, `users created in ${window.fullLabel}`),
      events: readCount(row?.events, `events created in ${window.fullLabel}`),
      campaigns: readCount(row?.campaigns, `campaigns created in ${window.fullLabel}`),
      participants: readCount(
        row?.participants,
        `participants created in ${window.fullLabel}`
      ),
    };
  });

  const eventCreationTrend: AdminEventCreationBucket[] = monthlyActivity.map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    fullLabel: bucket.fullLabel,
    count: bucket.events,
  }));

  if (recentEventsResult.error) {
    console.error(
      `[admin-dashboard] Failed to load recent events: ${recentEventsResult.error.message}`
    );
    throw new Error(DASHBOARD_LOAD_ERROR);
  }

  if (adminActivityResult.error) {
    console.error(
      `[admin-dashboard] Failed to load admin activity: ${adminActivityResult.error.message}`
    );
    throw new Error(DASHBOARD_LOAD_ERROR);
  }

  const recentRows = (recentEventsResult.data ?? []) as unknown as RecentEventRow[];
  const recentEvents: AdminRecentEventItem[] = recentRows.map((row) => ({
    id: row.id,
    title: row.title,
    slug: row.slug,
    status: row.status,
    createdAt: row.created_at,
    startAt: row.start_at,
    organizerName: resolveOrganizerName(row.profiles),
    isPubliclyViewable: row.status === "published",
  }));

  const activityRows = (adminActivityResult.data ?? []) as unknown as AdminActivityRow[];
  const recentAdminActivity: AdminRecentActivityItem[] = activityRows.map((row) => ({
    id: row.id,
    action: row.action,
    targetType: row.target_type,
    createdAt: row.created_at,
  }));

  const publishedEvents =
    statusCounts.find((item) => item.status === "published")?.count ?? 0;
  const draftEvents = statusCounts.find((item) => item.status === "draft")?.count ?? 0;

  const stats: AdminOverviewStats = {
    totalUsers: readCount(summary.totals?.users, "users"),
    totalEvents,
    totalCampaigns: readCount(summary.totals?.campaigns, "campaigns"),
    totalParticipants: readCount(summary.totals?.participants, "event participants"),
    publishedEvents,
    draftEvents,
  };
  const summaryTotalEvents = readCount(summary.totals?.events, "events");
  if (summaryTotalEvents !== totalEvents) {
    console.error("[admin-dashboard] Event total does not match status totals");
    throw new Error(DASHBOARD_LOAD_ERROR);
  }

  const viewerProfile = (viewerProfileResult.data ?? null) as ProfileNameSource | null;
  const viewerName = getPublicDisplayName(
    viewerProfile,
    { email: admin.email },
    "Platform Admin"
  );

  return {
    generatedAt: new Date().toISOString(),
    viewerName,
    stats,
    statusBreakdown,
    eventCreationTrend,
    monthlyActivity,
    recentEvents,
    recentAdminActivity,
  };
}
