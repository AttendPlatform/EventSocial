import type { Database } from "@/lib/supabase/database.types";

export type AdminEventStatus = Database["public"]["Enums"]["event_status"];

export interface AdminOverviewStats {
  totalUsers: number;
  totalEvents: number;
  totalCampaigns: number;
  totalParticipants: number;
  publishedEvents: number;
  draftEvents: number;
}

export interface AdminEventStatusBreakdownItem {
  status: AdminEventStatus;
  count: number;
  percentage: number;
}

export interface AdminEventCreationBucket {
  key: string;
  label: string;
  fullLabel: string;
  count: number;
}

export interface AdminRecentEventItem {
  id: string;
  title: string;
  slug: string;
  status: AdminEventStatus;
  createdAt: string;
  startAt: string;
  organizerName: string;
  isPubliclyViewable: boolean;
}

export interface AdminDashboardOverviewData {
  generatedAt: string;
  stats: AdminOverviewStats;
  statusBreakdown: AdminEventStatusBreakdownItem[];
  eventCreationTrend: AdminEventCreationBucket[];
  recentEvents: AdminRecentEventItem[];
}
