"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { CheckCheck, Inbox } from "lucide-react";
import type { Notification } from "@/lib/notifications/types";
import { recordNotificationInteraction } from "@/lib/notifications/client";
import { sanitizeNotificationActionUrl } from "@/lib/notifications/visual-rules";

interface NotificationDropdownProps {
  notifications: Notification[];
  unreadCount: number;
  loading: boolean;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  onClose: () => void;
}

export function NotificationDropdown({
  notifications,
  unreadCount,
  loading,
  markRead,
  markAllRead,
  onClose,
}: NotificationDropdownProps) {
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Handle click / touch outside to fold the dropdown
  useEffect(() => {
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;

      // The bell is the dropdown trigger. Let its click handler toggle the
      // panel instead of treating the trigger as an outside click first.
      if (target.closest('[aria-label="Notifications"]')) return;

      if (dropdownRef.current && !dropdownRef.current.contains(target)) {
        onClose();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const handleNotificationClick = async (notification: Notification) => {
    recordNotificationInteraction(notification.id, "click").catch(() => {});
    if (notification.status !== "read") {
      await markRead(notification.id);
    }
    onClose();
  };

  const visibleNotifications = notifications.filter(
    (item) =>
      item.status !== "dismissed" &&
      item.status !== "suppressed" &&
      item.status !== "expired"
  );
  const unreadVisibleNotifications = visibleNotifications.filter(
    (item) => item.status === "unread" || item.status === "sent"
  );
  const filteredNotifications =
    filter === "unread" ? unreadVisibleNotifications : visibleNotifications;

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-neutral-950/50 backdrop-blur-sm sm:hidden"
      />

      {/* Dropdown Container */}
      <div
        ref={dropdownRef}
        className="fixed inset-x-4 top-16 z-50 mx-auto max-w-sm overflow-hidden rounded-3xl border border-neutral-200/80 bg-white shadow-2xl ring-1 ring-black/5 animate-in dark:border-neutral-700 dark:bg-neutral-900 dark:ring-white/10 fade-in zoom-in-95 duration-150 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-3 sm:w-96 sm:rounded-2xl"
      >
        {/* HEADER */}
        <div className="border-b border-neutral-100 bg-neutral-50/60 px-5 py-4 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                  {unreadCount}
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-600 transition hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          {/* FILTER TABS */}
          <div className="mt-3 flex gap-1 rounded-xl bg-neutral-200/60 p-1 dark:bg-neutral-800">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`flex-1 rounded-lg py-1 text-xs font-medium transition ${
                filter === "all"
                  ? "bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white"
                  : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
              }`}
            >
              All ({visibleNotifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("unread")}
              className={`flex-1 rounded-lg py-1 text-xs font-medium transition ${
                filter === "unread"
                  ? "bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white"
                  : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
              }`}
            >
              Unread ({unreadVisibleNotifications.length})
            </button>
          </div>
        </div>

        {/* NOTIFICATION LIST */}
        <div className="max-h-[min(24rem,calc(100dvh-16rem))] overflow-y-auto divide-y divide-neutral-50 dark:divide-neutral-800">
          {loading ? (
            <div className="py-12 text-center text-xs text-neutral-400 dark:text-neutral-500">
              Loading updates...
            </div>
          ) : filteredNotifications.length > 0 ? (
            filteredNotifications.map((item) => {
              const isUnread = item.status === "unread" || item.status === "sent";
              const targetHref = sanitizeNotificationActionUrl(item.action_url) || "/notifications";

              return (
                <Link
                  key={item.id}
                  href={targetHref}
                  onClick={() => handleNotificationClick(item)}
                  className={`block px-5 py-3.5 transition hover:bg-neutral-50/80 dark:hover:bg-neutral-800/70 ${
                    isUnread ? "bg-violet-50/40 dark:bg-violet-500/10" : "dark:bg-neutral-900"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="pt-1.5">
                      <span
                        className={`block h-2 w-2 rounded-full ${
                          isUnread ? "bg-violet-600" : "bg-neutral-200 dark:bg-neutral-700"
                        }`}
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p
                            className={`text-xs text-neutral-900 dark:text-neutral-100 ${
                              isUnread ? "font-semibold" : "font-medium"
                            }`}
                          >
                            {item.title}
                          </p>
                          {item.priority === "urgent" && (
                            <span className="shrink-0 rounded bg-rose-100 px-1 py-0.5 text-[9px] font-bold text-rose-700 uppercase tracking-wider dark:bg-rose-500/15 dark:text-rose-300">
                              Urgent
                            </span>
                          )}
                          {item.priority === "high" && (
                            <span className="shrink-0 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-700 uppercase tracking-wider dark:bg-amber-500/15 dark:text-amber-300">
                              High
                            </span>
                          )}
                          {item.category === "recovery" && (
                            <span className="shrink-0 rounded bg-violet-100 px-1 py-0.5 text-[9px] font-bold text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                              Draft
                            </span>
                          )}
                        </div>

                        <span className="shrink-0 text-[10px] text-neutral-400 dark:text-neutral-500">
                          {new Date(item.created_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>

                      {item.message && (
                        <p className="mt-1 text-xs leading-relaxed text-neutral-600 line-clamp-2 dark:text-neutral-300">
                          {item.message}
                        </p>
                      )}

                      {item.action_label && (
                        <p className="mt-2 text-[11px] font-medium text-violet-600 dark:text-violet-400">
                          {item.action_label} &rarr;
                        </p>
                      )}
                    </div>

                    {item.image_url && (
                      <img
                        src={item.image_url}
                        alt={item.image_alt || item.title}
                        className="h-10 w-10 shrink-0 rounded-xl object-cover border border-neutral-200/70 dark:border-neutral-700"
                      />
                    )}
                  </div>
                </Link>
              );
            })
          ) : (
            <div className="py-14 text-center px-4">
              <Inbox className="mx-auto mb-2.5 h-7 w-7 text-neutral-300" />
              <p className="text-xs font-semibold text-neutral-800 dark:text-neutral-100">
                {filter === "unread" ? "No unread notifications" : "No notifications yet"}
              </p>
              <p className="mt-0.5 text-[11px] text-neutral-400 dark:text-neutral-500">
                We&apos;ll notify you when something important arrives.
              </p>
            </div>
          )}
        </div>

        {/* VIEW ALL FOOTER */}
        <div className="border-t border-neutral-100 bg-neutral-50/40 p-3 dark:border-neutral-800 dark:bg-neutral-900">
          <Link
            href="/notifications"
            onClick={onClose}
            className="flex w-full items-center justify-center rounded-xl bg-white border border-neutral-200/80 px-3 py-2.5 text-xs font-semibold text-neutral-700 shadow-xs transition hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          >
            View all notifications
          </Link>
        </div>
      </div>
    </>
  );
}