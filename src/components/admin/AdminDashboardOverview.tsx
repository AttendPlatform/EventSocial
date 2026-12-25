"use client";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  Clock,
  Compass,
  Download,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  Megaphone,
  Menu,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useTheme } from "@/components/theme/theme-provider";
import { toast } from "@/hooks/use-toast";
import type {
  AdminDashboardOverviewData,
  AdminEventStatus,
  AdminMonthlyActivityBucket,
  AdminRecentEventItem,
} from "@/types/admin";
import { AdminStatusDonut } from "./AdminStatusDonut";
import { AdminTrendChart } from "./AdminTrendChart";

interface AdminDashboardOverviewProps {
  data: AdminDashboardOverviewData;
}

const NUMBER_FORMATTER = new Intl.NumberFormat("en-US");
const DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "Africa/Lagos",
});
const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Africa/Lagos",
  timeZoneName: "short",
});

const STATUS_LABELS: Record<AdminEventStatus, string> = {
  published: "Published",
  draft: "Draft",
  paused: "Paused",
  completed: "Completed",
  cancelled: "Cancelled",
  rejected: "Rejected",
  archived: "Archived",
};

const THUMB_TINTS = [
  "thumb-violet",
  "thumb-sky",
  "thumb-amber",
  "thumb-emerald",
] as const;

const ACTIVITY_COLORS = ["#8b5cf6", "#22c55e", "#38bdf8", "#f59e0b"];

const subscribeHydration = () => () => {};
const getClientHydrated = () => true;
const getServerHydrated = () => false;

const SIDEBAR_LINKS = [
  { href: "/admin", label: "Overview", icon: LayoutGrid, active: true },
  { href: "/admin/promotions", label: "Promotions", icon: Megaphone, active: false },
];

const WORKSPACE_LINKS = [
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/dashboard", label: "Organizer dashboard", icon: LayoutDashboard },
  { href: "/settings", label: "Settings", icon: Settings },
];

const QUICK_LINKS = [
  {
    href: "/admin/promotions",
    title: "Promotions console",
    description: "Featured events, banners, broadcasts and admin controls",
    icon: Megaphone,
    featured: true,
  },
  {
    href: "/discover",
    title: "Events",
    description: "Browse published events across the platform",
    icon: Compass,
    featured: false,
  },
  {
    href: "/dashboard",
    title: "Campaigns & organizer dashboard",
    description: "Manage events, campaigns and attendee lists",
    icon: LayoutDashboard,
    featured: false,
  },
  {
    href: "/settings",
    title: "Account settings",
    description: "Profile, notifications and appearance preferences",
    icon: Settings,
    featured: false,
  },
];

function formatNumber(value: number): string {
  return NUMBER_FORMATTER.format(value);
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date TBA";
  return DATE_FORMATTER.format(date);
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Just now";
  return DATE_TIME_FORMATTER.format(date);
}

function getInitials(value: string): string {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "EV";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function formatAuditAction(action: string): string {
  const cleaned = action.replace(/[._]+/g, " ").trim();
  if (!cleaned) return "Admin action";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function getMetricDelta(values: number[]): {
  label: string;
  direction: "up" | "down";
} | null {
  if (values.length < 2) return null;
  const recent = values.slice(-6).reduce((sum, value) => sum + value, 0);
  const previous = values.slice(-12, -6).reduce((sum, value) => sum + value, 0);
  if (previous === 0) {
    return recent > 0 ? { label: "New", direction: "up" } : null;
  }
  const percentage = ((recent - previous) / previous) * 100;
  return {
    label: `${percentage >= 0 ? "+" : ""}${percentage.toFixed(1)}%`,
    direction: percentage >= 0 ? "up" : "down",
  };
}

function csvCell(value: string | number): string {
  const raw = String(value);
  const safe = /^[\s]*[=+\-@]|^[\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function Sparkline({
  values,
  color,
  gradientId,
}: {
  values: number[];
  color: string;
  gradientId: string;
}) {
  const max = Math.max(1, ...values);
  const top = 6;
  const bottom = 34;
  const points = values.map((value, index) => {
    const x = values.length <= 1 ? 60 : (index / (values.length - 1)) * 120;
    const y = bottom - (value / max) * (bottom - top);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const linePath = points.length > 0 ? `M ${points.join(" L ")}` : "";
  const areaPath = `${linePath} L 120 38 L 0 38 Z`;

  return (
    <div className="sparkline" aria-hidden="true">
      <svg viewBox="0 0 120 38" preserveAspectRatio="none">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.55" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path className="spark-fill" fill={`url(#${gradientId})`} d={areaPath} />
        <path className="spark-line" stroke={color} d={linePath} />
      </svg>
    </div>
  );
}

export function AdminDashboardOverview({ data }: AdminDashboardOverviewProps) {
  const {
    stats,
    statusBreakdown,
    monthlyActivity,
    recentEvents,
    recentAdminActivity,
    generatedAt,
    viewerName,
  } = data;

  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    subscribeHydration,
    getClientHydrated,
    getServerHydrated
  );
  const isDark = mounted && resolvedTheme === "dark";
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<AdminRecentEventItem | null>(null);
  const topSearchRef = useRef<HTMLInputElement>(null);
  const eventSearchRef = useRef<HTMLInputElement>(null);
  const modalCardRef = useRef<HTMLDivElement>(null);
  const modalCloseRef = useRef<HTMLButtonElement>(null);
  const modalTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSidebarOpen(false);
        setSelectedEvent(null);
        return;
      }
      if (event.key !== "/") return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)
      ) {
        return;
      }
      const topSearch = topSearchRef.current;
      const fallback = eventSearchRef.current;
      const visibleTopSearch = topSearch && topSearch.offsetParent !== null;
      const element = visibleTopSearch ? topSearch : fallback;
      if (element) {
        event.preventDefault();
        element.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!sidebarOpen && !selectedEvent) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [sidebarOpen, selectedEvent]);

  useEffect(() => {
    if (!selectedEvent) return;
    modalCloseRef.current?.focus();

    function handleModalTab(event: KeyboardEvent) {
      if (event.key !== "Tab") return;
      const card = modalCardRef.current;
      if (!card) return;
      const focusable = Array.from(
        card.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleModalTab);
    return () => {
      document.removeEventListener("keydown", handleModalTab);
      const trigger = modalTriggerRef.current;
      modalTriggerRef.current = null;
      if (trigger && document.contains(trigger)) {
        trigger.focus();
      }
    };
  }, [selectedEvent]);

  const filteredEvents = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return recentEvents;
    return recentEvents.filter((event) => {
      const fields = [
        event.title,
        event.organizerName,
        STATUS_LABELS[event.status],
        event.slug,
      ];
      return fields.some((field) => field.toLowerCase().includes(term));
    });
  }, [query, recentEvents]);

  const statusClass = (status: AdminEventStatus) => `status-${status}`;

  const statCards = [
    {
      key: "users",
      label: "Registered users",
      value: stats.totalUsers,
      description: "Profiles created on EventSocial",
      icon: Users,
      tint: "tint-violet",
      glow: "rgba(139, 92, 246, 0.22)",
      color: "#8b5cf6",
      values: monthlyActivity.map((bucket) => bucket.users),
    },
    {
      key: "events",
      label: "Total events",
      value: stats.totalEvents,
      description: `${formatNumber(stats.publishedEvents)} published, ${formatNumber(stats.draftEvents)} drafts`,
      icon: CalendarDays,
      tint: "tint-sky",
      glow: "rgba(56, 189, 248, 0.2)",
      color: "#38bdf8",
      values: monthlyActivity.map((bucket) => bucket.events),
    },
    {
      key: "campaigns",
      label: "Total campaigns",
      value: stats.totalCampaigns,
      description: "Promotional campaigns created",
      icon: Megaphone,
      tint: "tint-amber",
      glow: "rgba(245, 158, 11, 0.2)",
      color: "#f59e0b",
      values: monthlyActivity.map((bucket) => bucket.campaigns),
    },
    {
      key: "participants",
      label: "Attendees & registrations",
      value: stats.totalParticipants,
      description: "Active event participants",
      icon: UserCheck,
      tint: "tint-emerald",
      glow: "rgba(34, 197, 94, 0.18)",
      color: "#22c55e",
      values: monthlyActivity.map((bucket) => bucket.participants),
    },
  ];

  const viewerInitials = getInitials(viewerName);
  const closeSidebar = () => setSidebarOpen(false);
  const toggleTheme = () => setTheme(isDark ? "light" : "dark");

  function handleExport() {
    const rows: (string | number)[][] = [
      ["EventSocial admin overview"],
      ["Generated at", generatedAt],
      [],
      ["Metric", "Value"],
      ["Registered users", stats.totalUsers],
      ["Total events", stats.totalEvents],
      ["Published events", stats.publishedEvents],
      ["Draft events", stats.draftEvents],
      ["Total campaigns", stats.totalCampaigns],
      ["Attendees & registrations", stats.totalParticipants],
      [],
      ["Event status breakdown"],
      ["Status", "Count", "Percentage"],
      ...statusBreakdown.map((item) => [
        STATUS_LABELS[item.status],
        item.count,
        `${item.percentage}%`,
      ]),
      [],
      ["Monthly activity"],
      ["Month", "Users", "Events", "Campaigns", "Participants"],
      ...monthlyActivity.map((bucket: AdminMonthlyActivityBucket) => [
        bucket.fullLabel,
        bucket.users,
        bucket.events,
        bucket.campaigns,
        bucket.participants,
      ]),
      [],
      ["Recent events"],
      ["Title", "Organizer", "Event date", "Created", "Status"],
      ...recentEvents.map((event) => [
        event.title,
        event.organizerName,
        formatDate(event.startAt),
        formatDate(event.createdAt),
        STATUS_LABELS[event.status],
      ]),
    ];

    const csv = rows
      .map((row) => row.map((cell) => csvCell(cell)).join(","))
      .join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `eventsocial-admin-overview-${generatedAt.slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Admin overview CSV downloaded.");
  }

  const selectedEventIndex = selectedEvent
    ? recentEvents.findIndex((event) => event.id === selectedEvent.id)
    : -1;
  const selectedEventTint =
    THUMB_TINTS[(selectedEventIndex >= 0 ? selectedEventIndex : 0) % THUMB_TINTS.length];

  return (
    <div className="es-admin" data-admin-dashboard>
      <div className="adm-app-shell">
        <aside
          className={`sidebar ${sidebarOpen ? "open" : ""}`}
          id="admin-sidebar"
          aria-label="Admin navigation"
        >
          <div className="brand-row">
            <Link className="brand" href="/" onClick={closeSidebar}>
              <span className="brand-mark" aria-hidden="true">
                <Sparkles className="icon" />
              </span>
              <span className="brand-text">
                EventSocial<span className="brand-dot">.</span>
              </span>
            </Link>
            <button
              className="icon-btn sidebar-close"
              type="button"
              aria-label="Close navigation"
              onClick={closeSidebar}
            >
              <X className="icon" aria-hidden="true" />
            </button>
          </div>

          <div className="workspace-pill">
            <span className="workspace-avatar" aria-hidden="true">
              ES
            </span>
            <div>
              <strong>EventSocial</strong>
              <span>Admin workspace</span>
            </div>
          </div>

          <nav className="nav-group" aria-label="Admin sections">
            <p className="nav-label">Overview</p>
            {SIDEBAR_LINKS.map((link) => {
              const Icon = link.icon;
              return (
                <Link
                  key={link.href}
                  className={`nav-item ${link.active ? "active" : ""}`}
                  href={link.href}
                  aria-current={link.active ? "page" : undefined}
                  onClick={closeSidebar}
                >
                  <Icon className="icon" aria-hidden="true" />
                  {link.label}
                  {link.active && <span className="nav-badge">Live</span>}
                </Link>
              );
            })}
          </nav>

          <nav className="nav-group" aria-label="Platform">
            <p className="nav-label">Workspace</p>
            {WORKSPACE_LINKS.map((link) => {
              const Icon = link.icon;
              return (
                <Link
                  key={link.href}
                  className="nav-item"
                  href={link.href}
                  onClick={closeSidebar}
                >
                  <Icon className="icon" aria-hidden="true" />
                  {link.label}
                </Link>
              );
            })}
          </nav>

          <div className="sidebar-spacer" />

          <div className="sidebar-card">
            <div className="sidebar-card-icon" aria-hidden="true">
              <ShieldCheck className="icon" />
            </div>
            <p>Data status</p>
            <div className="health-row">
              <span>Live Supabase data</span>
              <span className="live-dot" aria-hidden="true" />
            </div>
            <div className="sidebar-updated">Updated {formatDateTime(generatedAt)}</div>
          </div>

          <div className="profile-row">
            <span className="avatar" aria-hidden="true">
              {viewerInitials}
            </span>
            <div className="profile-meta">
              <strong>{viewerName}</strong>
              <span>Platform Admin</span>
            </div>
            <button
              className="icon-btn js-theme-toggle"
              type="button"
              aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
              title={isDark ? "Switch to light theme" : "Switch to dark theme"}
              onClick={toggleTheme}
            >
              {isDark ? (
                <Sun className="icon" aria-hidden="true" />
              ) : (
                <Moon className="icon" aria-hidden="true" />
              )}
            </button>
          </div>
        </aside>

        <button
          type="button"
          className={`sidebar-backdrop ${sidebarOpen ? "is-visible" : ""}`}
          aria-label="Close navigation"
          aria-hidden={!sidebarOpen}
          tabIndex={sidebarOpen ? 0 : -1}
          onClick={closeSidebar}
        />

        <main className="main">
          <header className="topbar">
            <div className="topbar-left">
              <button
                className="icon-btn menu-btn"
                id="menuBtn"
                type="button"
                aria-label="Open navigation"
                aria-expanded={sidebarOpen}
                aria-controls="admin-sidebar"
                onClick={() => setSidebarOpen(true)}
              >
                <Menu className="icon" aria-hidden="true" />
              </button>
              <div className="crumbs">
                <span>Admin</span>
                <ChevronRight className="icon icon-sm" aria-hidden="true" />
                <strong>Overview</strong>
              </div>
            </div>

            <label className="search-box topbar-search">
              <Search className="icon icon-sm" aria-hidden="true" />
              <input
                ref={topSearchRef}
                type="search"
                placeholder="Filter recent events..."
                aria-label="Filter recent events"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <kbd>/</kbd>
            </label>

            <div className="topbar-right">
              <span className="sync-pill">
                <span className="live-dot" aria-hidden="true" />
                Updated {formatDateTime(generatedAt)}
              </span>
              <button
                className="icon-btn js-theme-toggle"
                type="button"
                aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
                title={isDark ? "Switch to light theme" : "Switch to dark theme"}
                onClick={toggleTheme}
              >
                {isDark ? (
                  <Sun className="icon" aria-hidden="true" />
                ) : (
                  <Moon className="icon" aria-hidden="true" />
                )}
              </button>
              <span className="avatar" title={viewerName} aria-hidden="true">
                {viewerInitials}
              </span>
            </div>
          </header>

          <section className="page-head" aria-labelledby="page-title">
            <div>
              <div className="eyebrow">
                <span className="live-dot" aria-hidden="true" />
                Platform Admin Console
                <span className="sep" aria-hidden="true" />
                <span className="eyebrow-muted">Live Supabase data</span>
              </div>
              <h1 id="page-title">Welcome back, {viewerName}</h1>
              <p>Monitor platform growth, event health and organizer activity at a glance.</p>
            </div>
            <div className="head-actions">
              <button className="btn" type="button" onClick={handleExport}>
                <Download className="icon icon-sm" aria-hidden="true" />
                Export
              </button>
              <Link className="btn btn-primary" href="/admin/promotions">
                <Megaphone className="icon icon-sm" aria-hidden="true" />
                Promotions console
              </Link>
            </div>
          </section>

          <section className="stats-grid" aria-label="Platform statistics">
            {statCards.map((card, index) => {
              const Icon = card.icon;
              const delta = getMetricDelta(card.values);
              const DeltaIcon =
                delta?.direction === "down" ? TrendingDown : TrendingUp;
              return (
                <article
                  key={card.key}
                  className="glass stat-card"
                  style={
                    {
                      "--i": index,
                      "--stat-glow": card.glow,
                    } as CSSProperties
                  }
                >
                  <div className="stat-top">
                    <div className={`stat-icon ${card.tint}`} aria-hidden="true">
                      <Icon className="icon" />
                    </div>
                    {delta && (
                      <span
                        className={`delta ${delta.direction}`}
                        title="Last 6 months compared with the previous 6 months"
                      >
                        <DeltaIcon className="icon" aria-hidden="true" />
                        {delta.label}
                      </span>
                    )}
                  </div>
                  <p className="stat-label">{card.label}</p>
                  <p className="stat-value">{formatNumber(card.value)}</p>
                  <p className="stat-sub">{card.description}</p>
                  <Sparkline
                    values={card.values}
                    color={card.color}
                    gradientId={`adm-spark-${card.key}`}
                  />
                </article>
              );
            })}
          </section>

          <section className="section-grid" aria-label="Analytics">
            <AdminTrendChart buckets={monthlyActivity} />
            <AdminStatusDonut items={statusBreakdown} total={stats.totalEvents} />
          </section>

          <section className="section-grid" aria-label="Recent activity">
            <article
              className="glass panel events-panel"
              style={{ "--i": 2 } as CSSProperties}
            >
              <div className="panel-head">
                <div className="panel-title-row">
                  <span className="panel-icon tint-sky" aria-hidden="true">
                    <CalendarDays className="icon" />
                  </span>
                  <div>
                    <h2>Recently created events</h2>
                    <p>The latest events added to the platform</p>
                  </div>
                </div>
                <div className="events-tools">
                  <label className="search-box">
                    <Search className="icon icon-sm" aria-hidden="true" />
                    <input
                      ref={eventSearchRef}
                      type="search"
                      placeholder="Filter events..."
                      aria-label="Filter recent events"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </label>
                  <Link className="btn" href="/discover">
                    Browse events
                    <ArrowRight className="icon icon-sm" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              {recentEvents.length === 0 ? (
                <div className="empty-state">
                  <CalendarDays className="icon" aria-hidden="true" />
                  <strong>No events yet</strong>
                  <span>Events created by organizers will appear here.</span>
                </div>
              ) : filteredEvents.length === 0 ? (
                <div className="empty-state">
                  <Search className="icon" aria-hidden="true" />
                  <strong>No events match your search</strong>
                  <span>Try a different event title, organizer or status.</span>
                </div>
              ) : (
                <ul className="event-list">
                  {filteredEvents.map((event, index) => {
                    const initials = getInitials(event.title);
                    const tint = THUMB_TINTS[index % THUMB_TINTS.length];
                    const content = (
                      <>
                        <span className={`event-thumb ${tint}`} aria-hidden="true">
                          {initials}
                        </span>
                        <span className="event-main">
                          <span className="event-title-row">
                            <strong>{event.title}</strong>
                            <span className={`status-pill ${statusClass(event.status)}`}>
                              {STATUS_LABELS[event.status]}
                            </span>
                          </span>
                          <span className="event-meta">
                            <span>
                              <Users className="icon" aria-hidden="true" />
                              {event.organizerName}
                            </span>
                            <span>
                              <CalendarDays className="icon" aria-hidden="true" />
                              Event date: {formatDate(event.startAt)}
                            </span>
                            <span>
                              <Clock className="icon" aria-hidden="true" />
                              Created {formatDate(event.createdAt)}
                            </span>
                          </span>
                        </span>
                      </>
                    );

                    return (
                      <li key={event.id} className="event-item">
                        {event.isPubliclyViewable ? (
                          <Link className="event-row" href={`/events/${event.id}`}>
                            {content}
                            <ArrowUpRight
                              className="icon icon-sm event-action"
                              aria-hidden="true"
                            />
                          </Link>
                        ) : (
                          <button
                            type="button"
                            className="event-row event-row-button"
                            title="Open event details. This event is not published yet."
                            onClick={(clickEvent) => {
                              modalTriggerRef.current = clickEvent.currentTarget;
                              setSelectedEvent(event);
                            }}
                          >
                            {content}
                            <span className="event-action is-locked" aria-hidden="true">
                              <Lock className="icon icon-sm" />
                            </span>
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </article>

            <div className="side-stack">
              <article
                className="glass panel"
                style={{ "--i": 3 } as CSSProperties}
              >
                <div className="panel-title-row">
                  <span className="panel-icon tint-amber" aria-hidden="true">
                    <Compass className="icon" />
                  </span>
                  <div>
                    <h2>Quick navigation</h2>
                    <p>Jump to the admin console and platform tools</p>
                  </div>
                </div>

                <div className="quick-grid">
                  {QUICK_LINKS.map((link) => {
                    const Icon = link.icon;
                    return (
                      <Link
                        key={link.href}
                        className={`quick-link ${link.featured ? "featured" : ""}`}
                        href={link.href}
                      >
                        <span className="quick-icon" aria-hidden="true">
                          <Icon className="icon" />
                        </span>
                        <span className="quick-copy">
                          <strong>{link.title}</strong>
                          <span>{link.description}</span>
                        </span>
                        <ArrowRight
                          className="icon icon-sm quick-arrow"
                          aria-hidden="true"
                        />
                      </Link>
                    );
                  })}
                </div>
              </article>

              <article
                className="glass panel"
                style={{ "--i": 4 } as CSSProperties}
              >
                <div className="panel-title-row">
                  <span className="panel-icon tint-emerald" aria-hidden="true">
                    <Activity className="icon" />
                  </span>
                  <div>
                    <h2>Latest admin activity</h2>
                    <p>Recent promotion and broadcast actions</p>
                  </div>
                </div>

                {recentAdminActivity.length === 0 ? (
                  <div className="empty-state">
                    <Inbox className="icon" aria-hidden="true" />
                    <strong>No admin activity yet</strong>
                    <span>Promotion and broadcast actions will appear here.</span>
                  </div>
                ) : (
                  <ul className="activity-list">
                    {recentAdminActivity.map((item, index) => (
                      <li key={item.id} className="activity-item">
                        <span
                          className="activity-dot"
                          style={{
                            background: ACTIVITY_COLORS[index % ACTIVITY_COLORS.length],
                          }}
                          aria-hidden="true"
                        />
                        <div className="activity-copy">
                          <p>{formatAuditAction(item.action)}</p>
                          <span>{formatDateTime(item.createdAt)}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            </div>
          </section>

          <footer className="page-foot">
            <span>
              <ShieldCheck className="icon icon-sm" aria-hidden="true" />
              Live Supabase data
            </span>
            <span>EventSocial Admin</span>
          </footer>
        </main>
      </div>

      {selectedEvent && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedEvent(null);
            }
          }}
        >
          <div
            ref={modalCardRef}
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-event-modal-title"
          >
            <div className="modal-head">
              <span className={`event-thumb ${selectedEventTint}`} aria-hidden="true">
                {getInitials(selectedEvent.title)}
              </span>
              <div className="modal-head-copy">
                <h3 id="admin-event-modal-title">{selectedEvent.title}</h3>
                <span className={`status-pill ${statusClass(selectedEvent.status)}`}>
                  {STATUS_LABELS[selectedEvent.status]}
                </span>
              </div>
              <button
                ref={modalCloseRef}
                type="button"
                className="icon-btn modal-close"
                aria-label="Close event details"
                onClick={() => setSelectedEvent(null)}
              >
                <X className="icon" aria-hidden="true" />
              </button>
            </div>

            <dl className="modal-meta">
              <div>
                <dt>Organizer</dt>
                <dd>{selectedEvent.organizerName}</dd>
              </div>
              <div>
                <dt>Event date</dt>
                <dd>{formatDate(selectedEvent.startAt)}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{formatDate(selectedEvent.createdAt)}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{STATUS_LABELS[selectedEvent.status]}</dd>
              </div>
            </dl>

            <p className="modal-note">
              This event is not published yet, so it has no public page. Published
              events open directly from the recent events list.
            </p>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setSelectedEvent(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
