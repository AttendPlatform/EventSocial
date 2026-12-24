import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  Clock,
  Compass,
  Inbox,
  LayoutDashboard,
  Megaphone,
  Settings,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import type {
  AdminDashboardOverviewData,
  AdminEventStatus,
} from "@/types/admin";

interface AdminDashboardOverviewProps {
  data: AdminDashboardOverviewData;
}

const NUMBER_FORMATTER = new Intl.NumberFormat("en-US");
const DATE_FORMATTER = new Intl.DateTimeFormat("en-NG", {
  month: "short",
  day: "numeric",
  year: "numeric",
});
const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-NG", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const STATUS_META: Record<
  AdminEventStatus,
  { label: string; dotClass: string; badgeClass: string }
> = {
  published: {
    label: "Published",
    dotClass: "bg-violet-600",
    badgeClass:
      "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300",
  },
  draft: {
    label: "Draft",
    dotClass: "bg-amber-500",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300",
  },
  paused: {
    label: "Paused",
    dotClass: "bg-sky-500",
    badgeClass:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300",
  },
  completed: {
    label: "Completed",
    dotClass: "bg-emerald-500",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300",
  },
  cancelled: {
    label: "Cancelled",
    dotClass: "bg-rose-500",
    badgeClass:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300",
  },
  rejected: {
    label: "Rejected",
    dotClass: "bg-red-500",
    badgeClass:
      "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300",
  },
  archived: {
    label: "Archived",
    dotClass: "bg-neutral-400",
    badgeClass: "border-neutral-200 bg-neutral-100 text-neutral-600",
  },
};

const QUICK_LINKS = [
  {
    href: "/admin/promotions",
    title: "Promotions console",
    description: "Featured events, promotional banners, broadcasts and admin controls.",
    icon: Megaphone,
    featured: true,
  },
  {
    href: "/discover",
    title: "Events",
    description: "Browse published events across the platform.",
    icon: Compass,
    featured: false,
  },
  {
    href: "/dashboard",
    title: "Campaigns & organizer dashboard",
    description: "Manage your events, campaigns and attendee lists.",
    icon: LayoutDashboard,
    featured: false,
  },
  {
    href: "/settings",
    title: "Account settings",
    description: "Profile, notifications and appearance preferences.",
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

export function AdminDashboardOverview({ data }: AdminDashboardOverviewProps) {
  const { stats, statusBreakdown, eventCreationTrend, recentEvents, generatedAt } = data;

  const statCards = [
    {
      label: "Registered users",
      value: stats.totalUsers,
      description: "Profiles created on EventSocial",
      icon: Users,
      iconClass: "border-violet-100 bg-violet-50 text-violet-600",
    },
    {
      label: "Total events",
      value: stats.totalEvents,
      description: `${formatNumber(stats.publishedEvents)} published, ${formatNumber(stats.draftEvents)} drafts`,
      icon: CalendarDays,
      iconClass: "border-blue-100 bg-blue-50 text-blue-600",
    },
    {
      label: "Total campaigns",
      value: stats.totalCampaigns,
      description: "Promotional campaigns created",
      icon: Megaphone,
      iconClass: "border-amber-100 bg-amber-50 text-amber-600",
    },
    {
      label: "Attendees & registrations",
      value: stats.totalParticipants,
      description: "Active event participants",
      icon: UserCheck,
      iconClass: "border-emerald-100 bg-emerald-50 text-emerald-600",
    },
  ];

  const totalTrendEvents = eventCreationTrend.reduce((sum, item) => sum + item.count, 0);
  const maxTrendCount = Math.max(1, ...eventCreationTrend.map((item) => item.count));
  const chartSummary = eventCreationTrend
    .map((item) => `${item.fullLabel}: ${formatNumber(item.count)}`)
    .join(", ");

  return (
    <main className="min-h-screen bg-neutral-50/40 pb-20">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                Platform Admin Console
              </div>
              <h1 className="mt-3 font-serif text-3xl font-bold tracking-tight text-neutral-950">
                Admin Overview
              </h1>
              <p className="mt-1 text-sm text-neutral-500">
                Monitor platform growth, event health and recent organizer activity.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-[11px] font-medium text-neutral-500">
                <Clock className="h-3.5 w-3.5" />
                Updated {formatDateTime(generatedAt)}
              </span>
              <Link
                href="/admin/promotions"
                className="inline-flex items-center gap-2 rounded-full bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-violet-700"
              >
                <Megaphone className="h-3.5 w-3.5" />
                Promotions console
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 px-5 py-8 sm:px-6">
        <section aria-labelledby="overview-stats-heading">
          <h2 id="overview-stats-heading" className="sr-only">
            Overview statistics
          </h2>
          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
            {statCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm transition hover:shadow-md sm:p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-xs font-medium text-neutral-500">{card.label}</span>
                    <div className={`rounded-xl border p-2 ${card.iconClass}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>
                  <p className="mt-2 font-serif text-2xl font-bold text-neutral-950 sm:text-3xl">
                    {formatNumber(card.value)}
                  </p>
                  <p className="mt-1 text-[11px] text-neutral-400">{card.description}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section
          aria-label="Analytics"
          className="grid gap-4 sm:gap-6 lg:grid-cols-3"
        >
          <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6 lg:col-span-2">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-xl border border-violet-100 bg-violet-50 p-2 text-violet-600">
                    <BarChart3 className="h-4 w-4" />
                  </span>
                  <h2 className="font-serif text-lg font-bold text-neutral-950">
                    Event creation trend
                  </h2>
                </div>
                <p className="mt-1 text-xs text-neutral-500">
                  Events created per month over the last 6 months.
                </p>
              </div>
              <div className="hidden text-right sm:block">
                <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">
                  Last 6 months
                </p>
                <p className="text-lg font-bold text-neutral-950">
                  {formatNumber(totalTrendEvents)}
                </p>
              </div>
            </div>

            {totalTrendEvents === 0 ? (
              <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-neutral-200 bg-neutral-50/70 px-6 py-12 text-center">
                <Inbox className="h-8 w-8 text-neutral-300" />
                <p className="mt-3 text-sm font-semibold text-neutral-700">
                  No events created yet
                </p>
                <p className="mt-1 text-xs text-neutral-500">
                  New events will appear here as organizers create them.
                </p>
              </div>
            ) : (
              <figure className="mt-6">
                <div
                  role="img"
                  aria-label={`Events created per month over the last 6 months. ${chartSummary}.`}
                  className="flex h-56 items-end gap-2 sm:gap-4"
                >
                  {eventCreationTrend.map((item) => {
                    const heightPercent =
                      item.count > 0
                        ? Math.max(8, Math.round((item.count / maxTrendCount) * 100))
                        : 0;

                    return (
                      <div
                        key={item.key}
                        className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"
                      >
                        <span className="text-[11px] font-semibold tabular-nums text-neutral-700">
                          {formatNumber(item.count)}
                        </span>
                        <div className="flex w-full flex-1 items-end justify-center">
                          <div
                            title={`${item.fullLabel}: ${formatNumber(item.count)} events`}
                            className={`w-full max-w-12 rounded-t-lg ${
                              item.count > 0
                                ? "bg-gradient-to-t from-violet-700 to-violet-400"
                                : "bg-neutral-200"
                            }`}
                            style={{
                              height: item.count > 0 ? `${heightPercent}%` : "4px",
                            }}
                          />
                        </div>
                        <span className="text-[11px] font-medium text-neutral-500">
                          {item.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <figcaption className="sr-only">
                  {eventCreationTrend
                    .map((item) => `${item.fullLabel}: ${item.count}`)
                    .join(", ")}
                </figcaption>
              </figure>
            )}
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="font-serif text-lg font-bold text-neutral-950">
              Event status breakdown
            </h2>
            <p className="mt-1 text-xs text-neutral-500">
              Published versus draft and lifecycle distribution.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-violet-100 bg-violet-50/70 p-3">
                <p className="text-[11px] font-medium text-violet-700">Published</p>
                <p className="mt-1 font-serif text-xl font-bold text-neutral-950">
                  {formatNumber(stats.publishedEvents)}
                </p>
              </div>
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
                <p className="text-[11px] font-medium text-neutral-600">Drafts</p>
                <p className="mt-1 font-serif text-xl font-bold text-neutral-950">
                  {formatNumber(stats.draftEvents)}
                </p>
              </div>
            </div>

            {stats.totalEvents === 0 ? (
              <div className="mt-5 rounded-xl border border-dashed border-neutral-200 px-4 py-8 text-center">
                <p className="text-sm font-semibold text-neutral-700">No event status data yet</p>
                <p className="mt-1 text-xs text-neutral-500">
                  Status counts appear once events are created.
                </p>
              </div>
            ) : (
              <ul className="mt-5 space-y-3">
                {statusBreakdown.map((item) => {
                  const meta = STATUS_META[item.status];
                  return (
                    <li key={item.status}>
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="flex items-center gap-2 font-medium text-neutral-700">
                          <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                          {meta.label}
                        </span>
                        <span className="tabular-nums font-semibold text-neutral-800">
                          {formatNumber(item.count)}{" "}
                          <span className="font-normal text-neutral-400">
                            ({item.percentage}%)
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-neutral-100">
                        <div
                          className={`h-full rounded-full ${meta.dotClass}`}
                          style={{
                            width:
                              item.count > 0
                                ? `${Math.max(2, item.percentage)}%`
                                : "0%",
                          }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        <section className="grid gap-4 sm:gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6 lg:col-span-2">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-xl border border-blue-100 bg-blue-50 p-2 text-blue-600">
                    <CalendarDays className="h-4 w-4" />
                  </span>
                  <h2 className="font-serif text-lg font-bold text-neutral-950">
                    Recently created events
                  </h2>
                </div>
                <p className="mt-1 text-xs text-neutral-500">
                  The latest events added to the platform.
                </p>
              </div>
              <Link
                href="/discover"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-neutral-700 transition hover:bg-neutral-50"
              >
                Browse events
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {recentEvents.length === 0 ? (
              <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-neutral-200 bg-neutral-50/70 px-6 py-12 text-center">
                <CalendarDays className="h-8 w-8 text-neutral-300" />
                <p className="mt-3 text-sm font-semibold text-neutral-700">No events yet</p>
                <p className="mt-1 text-xs text-neutral-500">
                  Events created by organizers will appear here.
                </p>
              </div>
            ) : (
              <ul className="mt-4 -mx-3 divide-y divide-neutral-100">
                {recentEvents.map((event) => {
                  const meta = STATUS_META[event.status];
                  const rowContent = (
                    <>
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 text-violet-600">
                        <CalendarDays className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="truncate text-sm font-semibold text-neutral-950">
                            {event.title}
                          </h3>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500">
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3 text-neutral-400" />
                            {event.organizerName}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="h-3 w-3 text-neutral-400" />
                            Event date: {formatDate(event.startAt)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-neutral-400" />
                            Created {formatDate(event.createdAt)}
                          </span>
                        </div>
                      </div>
                      {event.isPubliclyViewable && (
                        <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-neutral-300 transition group-hover:text-violet-600" />
                      )}
                    </>
                  );

                  return (
                    <li key={event.id}>
                      {event.isPubliclyViewable ? (
                        <Link
                          href={`/events/${event.id}`}
                          className="group flex items-start gap-3 rounded-xl px-3 py-3 transition hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                        >
                          {rowContent}
                        </Link>
                      ) : (
                        <div
                          title="This event is not published yet, so it has no public page."
                          className="flex items-start gap-3 px-3 py-3"
                        >
                          {rowContent}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-2">
              <span className="rounded-xl border border-amber-100 bg-amber-50 p-2 text-amber-600">
                <Compass className="h-4 w-4" />
              </span>
              <h2 className="font-serif text-lg font-bold text-neutral-950">
                Quick navigation
              </h2>
            </div>
            <p className="mt-1 text-xs text-neutral-500">
              Jump to the admin console and related platform tools.
            </p>

            <div className="mt-4 flex flex-col gap-2">
              {QUICK_LINKS.map((link) => {
                const Icon = link.icon;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`group flex items-start gap-3 rounded-xl border p-3.5 transition ${
                      link.featured
                        ? "border-violet-200 bg-violet-50/70 hover:border-violet-300 hover:bg-violet-50 dark:border-violet-500/30 dark:bg-violet-500/10 dark:hover:bg-violet-500/15"
                        : "border-neutral-200 bg-white hover:border-violet-200 hover:bg-neutral-50 dark:hover:border-violet-500/30 dark:hover:bg-violet-500/10"
                    }`}
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                        link.featured
                          ? "border-violet-200 bg-white text-violet-600"
                          : "border-neutral-200 bg-neutral-50 text-neutral-500"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-neutral-900">{link.title}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-neutral-500">
                        {link.description}
                      </p>
                    </div>
                    <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-neutral-300 transition group-hover:translate-x-0.5 group-hover:text-violet-600" />
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
