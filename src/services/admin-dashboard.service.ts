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
  AdminOverviewStats,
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

const ACTIVE_PARTICIPANT_STATUSES = [
  "attending",
  "registered",
  "ticketed",
  "attended",
] as const;

const TREND_MONTH_COUNT = 6;
const RECENT_EVENTS_LIMIT = 6;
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

interface CountResult {
  count: number | null;
  error: { message: string } | null;
}

interface TrendWindow extends AdminEventCreationBucket {
  startIso: string;
  endIso: string;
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

function readCount(result: CountResult, label: string): number {
  if (result.error) {
    console.error(`[admin-dashboard] Failed to count ${label}: ${result.error.message}`);
    throw new Error(DASHBOARD_LOAD_ERROR);
  }
  if (result.count === null) {
    console.error(`[admin-dashboard] Missing count value for ${label}`);
    throw new Error(DASHBOARD_LOAD_ERROR);
  }

  return result.count;
}

function buildTrendWindows(referenceDate: Date): TrendWindow[] {
  const year = referenceDate.getUTCFullYear();
  const month = referenceDate.getUTCMonth();
  const windows: TrendWindow[] = [];

  for (let offset = TREND_MONTH_COUNT - 1; offset >= 0; offset -= 1) {
    const start = new Date(Date.UTC(year, month - offset, 1));
    const end = new Date(Date.UTC(year, month - offset + 1, 1));
    const key = `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}`;

    windows.push({
      key,
      label: TREND_MONTH_LABEL_FORMATTER.format(start),
      fullLabel: TREND_MONTH_FULL_FORMATTER.format(start),
      count: 0,
      startIso: start.toISOString(),
      endIso: end.toISOString(),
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

export async function getAdminDashboardOverview(): Promise<AdminDashboardOverviewData> {
  await requirePlatformAdmin();

  // Platform-wide totals need reads across all events and profiles, which user-scoped RLS restricts, so this runs only after the platform admin check above.
  const supabase = createServiceClient();
  const trendWindows = buildTrendWindows(new Date());

  const [
    usersResult,
    campaignsResult,
    participantsResult,
    statusResults,
    trendResults,
    recentEventsResult,
  ] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    supabase.from("campaigns").select("id", { count: "exact", head: true }),
    supabase
      .from("event_participants")
      .select("id", { count: "exact", head: true })
      .in("status", [...ACTIVE_PARTICIPANT_STATUSES]),
    Promise.all(
      EVENT_STATUSES.map((status) =>
        supabase
          .from("events")
          .select("id", { count: "exact", head: true })
          .eq("status", status)
      )
    ),
    Promise.all(
      trendWindows.map((window) =>
        supabase
          .from("events")
          .select("id", { count: "exact", head: true })
          .gte("created_at", window.startIso)
          .lt("created_at", window.endIso)
      )
    ),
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
  ]);

  const totalUsers = readCount(usersResult, "users");
  const totalCampaigns = readCount(campaignsResult, "campaigns");
  const totalParticipants = readCount(participantsResult, "event participants");

  const statusCounts = EVENT_STATUSES.map((status, index) => ({
    status,
    count: readCount(statusResults[index], `events with status ${status}`),
  }));
  const totalEvents = statusCounts.reduce((sum, item) => sum + item.count, 0);

  const statusBreakdown: AdminEventStatusBreakdownItem[] = statusCounts.map((item) => ({
    status: item.status,
    count: item.count,
    percentage: totalEvents > 0 ? Math.round((item.count / totalEvents) * 100) : 0,
  }));

  const eventCreationTrend: AdminEventCreationBucket[] = trendWindows.map((window, index) => ({
    key: window.key,
    label: window.label,
    fullLabel: window.fullLabel,
    count: readCount(trendResults[index], `events created in ${window.fullLabel}`),
  }));

  if (recentEventsResult.error) {
    console.error(
      `[admin-dashboard] Failed to load recent events: ${recentEventsResult.error.message}`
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

  const publishedEvents =
    statusCounts.find((item) => item.status === "published")?.count ?? 0;
  const draftEvents = statusCounts.find((item) => item.status === "draft")?.count ?? 0;

  const stats: AdminOverviewStats = {
    totalUsers,
    totalEvents,
    totalCampaigns,
    totalParticipants,
    publishedEvents,
    draftEvents,
  };

  return {
    generatedAt: new Date().toISOString(),
    stats,
    statusBreakdown,
    eventCreationTrend,
    recentEvents,
  };
}
