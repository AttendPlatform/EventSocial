"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bell, CheckCheck, Settings, X } from "lucide-react";
import { useNotifications } from "@/hooks/useNotifications";
import { recordNotificationInteraction } from "@/lib/notifications/client";
import { sanitizeNotificationActionUrl } from "@/lib/notifications/visual-rules";
import type {
  AbandonedActionRecord,
  Notification,
} from "@/lib/notifications/types";
import { getActiveAbandonedActionsAction } from "@/app/actions/abandoned-actions";
import { RecoveryBannerCard } from "@/components/notifications/RecoveryBannerCard";

type NotificationCategoryFilter =
  | "all"
  | "events"
  | "campaigns"
  | "reminders"
  | "social";

function formatNotificationDate(date: string) {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function matchesCategory(
  item: Notification,
  filter: NotificationCategoryFilter
): boolean {
  if (filter === "all") return true;

  if (filter === "events") {
    return Boolean(
      item.category?.startsWith("event_") ||
        item.category === "new_events" ||
        item.category === "trending_events" ||
        item.category === "featured_promotion" ||
        item.event_id
    );
  }

  if (filter === "campaigns") {
    return Boolean(
      item.category?.startsWith("campaign_") ||
        item.campaign_id
    );
  }

  if (filter === "reminders") {
    return Boolean(
      item.category === "event_reminder" ||
        item.category === "reminder" ||
        item.category === "recovery" ||
        item.type?.includes("reminder") ||
        item.type?.includes("abandoned")
    );
  }

  if (filter === "social") {
    return Boolean(
      item.category === "social" ||
        item.type === "friend_attending"
    );
  }

  return true;
}

export default function NotificationsPage() {
  const [categoryFilter, setCategoryFilter] =
    useState<NotificationCategoryFilter>("all");
  const [recoveryActions, setRecoveryActions] = useState<
    AbandonedActionRecord[]
  >([]);

  useEffect(() => {
    let active = true;
    getActiveAbandonedActionsAction().then((res) => {
      if (active && res.ok) {
        setRecoveryActions(res.actions);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const {
    notifications,
    unreadCount,
    loading,
    markRead,
    markAllRead,
    dismissNotification,
  } = useNotifications("all", { autoFetchList: true });

  const activeNotifications = notifications.filter((item) => {
    if (
      item.status === "dismissed" ||
      item.status === "suppressed" ||
      item.status === "expired"
    ) {
      return false;
    }
    return matchesCategory(item, categoryFilter);
  });

  const handleNotificationClick = (notification: Notification) => {
    recordNotificationInteraction(notification.id, "click").catch(() => {});
    if (notification.status !== "read") {
      markRead(notification.id);
    }
  };

  const handleDismiss = (e: React.MouseEvent, notificationId: string) => {
    e.preventDefault();
    e.stopPropagation();
    dismissNotification(notificationId);
  };

  const filterTabs = [
    { id: "all", label: "All" },
    { id: "events", label: "Events" },
    { id: "campaigns", label: "Campaigns" },
    { id: "reminders", label: "Reminders" },
    { id: "social", label: "Social" },
  ] as const;

  return (
    <main data-notifications-page className="min-h-screen bg-neutral-50/50 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        {/* Header Section */}
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Link
              href="/"
              className="mb-4 inline-flex items-center gap-2 text-xs font-medium text-neutral-500 transition hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to dashboard
            </Link>

            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-violet-600 shadow-xs dark:bg-violet-500/20 dark:text-violet-300">
                <Bell className="h-5 w-5" />
              </div>

              <div>
                <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
                  Notifications
                </h1>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {unreadCount > 0
                    ? `${unreadCount} unread notification${unreadCount === 1 ? "" : "s"}`
                    : "You're all caught up"}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <Link
              href="/settings/notifications"
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-medium text-neutral-700 shadow-xs transition hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <Settings className="h-3.5 w-3.5 text-neutral-500" />
              Settings
            </Link>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-medium text-violet-700 shadow-xs transition hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-500/10 dark:text-violet-300 dark:hover:bg-violet-500/20"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="mb-6 flex items-center gap-2 overflow-x-auto pb-2">
          {filterTabs.map((tab) => {
            const isActive = categoryFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  isActive
                    ? "bg-violet-600 text-white shadow-xs"
                    : "border border-neutral-200/80 bg-white text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {(categoryFilter === "all" || categoryFilter === "reminders") &&
          recoveryActions.length > 0 && (
            <div className="mb-6 space-y-3">
              {recoveryActions.map((action) => (
                <RecoveryBannerCard
                  key={action.id}
                  action={action}
                  onDismissed={(id) =>
                    setRecoveryActions((prev) =>
                      prev.filter((item) => item.id !== id)
                    )
                  }
                />
              ))}
            </div>
          )}

        {/* Content Section */}
        {loading ? (
          <div className="py-20 text-center text-xs text-neutral-400 dark:text-neutral-500">
            Loading notifications...
          </div>
        ) : activeNotifications.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-neutral-200 bg-white py-16 text-center shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
            <Bell className="mx-auto mb-3 h-8 w-8 text-neutral-300" />
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              No notifications in this view
            </h2>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Activity from your events, campaigns, and reminders will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
            {activeNotifications.map((notification) => {
              const unread =
                notification.status === "unread" || notification.status === "sent";
              const safeActionUrl = sanitizeNotificationActionUrl(
                notification.action_url
              );
              const itemBody = (
                <div className="flex gap-4">
                  {notification.image_url ? (
                    <div className="mt-1 h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-neutral-200/80 bg-neutral-100 shadow-xs dark:border-neutral-700 dark:bg-neutral-800">
                      <img
                        src={notification.image_url}
                        alt={notification.image_alt || notification.title}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-600 shadow-xs dark:bg-violet-500/20 dark:text-violet-300">
                      <Bell className="h-4 w-4" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-start justify-between gap-2 sm:gap-4">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2
                            className={`text-xs sm:text-sm ${
                              unread
                                ? "font-semibold text-neutral-900 dark:text-neutral-100"
                                : "font-medium text-neutral-800 dark:text-neutral-200"
                            }`}
                          >
                            {notification.title}
                          </h2>

                          {notification.priority === "urgent" && (
                            <span className="rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 uppercase tracking-wider dark:bg-rose-500/15 dark:text-rose-300">
                              Urgent
                            </span>
                          )}

                          {notification.priority === "high" && (
                            <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700 uppercase tracking-wider dark:bg-amber-500/15 dark:text-amber-300">
                              High
                            </span>
                          )}

                          {notification.category === "recovery" && (
                            <span className="rounded-md bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                              Draft recovery
                            </span>
                          )}
                        </div>

                        {notification.message && (
                          <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
                            {notification.message}
                          </p>
                        )}

                        {notification.why_recommended && (
                          <p className="text-[11px] font-medium text-violet-600 dark:text-violet-300">
                            {notification.why_recommended}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {unread && (
                          <span className="h-2.5 w-2.5 rounded-full bg-violet-600 shadow-xs" />
                        )}

                        <button
                          type="button"
                          onClick={(e) => handleDismiss(e, notification.id)}
                          aria-label="Dismiss notification"
                          className="rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-700 dark:hover:text-neutral-200"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-4">
                      <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                        {formatNotificationDate(notification.created_at)}
                      </span>

                      {safeActionUrl && notification.action_label && (
                        <span className="text-xs font-medium text-violet-600 dark:text-violet-300">
                          {notification.action_label} &rarr;
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );

              return (
                <div
                  key={notification.id}
                  className={`border-b border-neutral-100 last:border-b-0 transition ${
                    unread ? "bg-violet-50/40 dark:bg-violet-500/[0.09]" : "bg-white hover:bg-neutral-50/50 dark:bg-neutral-900 dark:hover:bg-neutral-800/80"
                  }`}
                >
                  {safeActionUrl ? (
                    <Link
                      href={safeActionUrl}
                      onClick={() => handleNotificationClick(notification)}
                      className="block px-5 py-4 sm:px-6"
                    >
                      {itemBody}
                    </Link>
                  ) : (
                    <div
                      onClick={() => handleNotificationClick(notification)}
                      className="block px-5 py-4 sm:px-6"
                    >
                      {itemBody}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
