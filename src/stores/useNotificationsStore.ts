import { create } from 'zustand';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import {
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  dismissNotification as dismissNotificationClient,
  recordNotificationInteraction,
} from '@/lib/notifications/client';
import {
  enqueuePopupNotification,
  getNotificationDedupeKey,
  isVisualNotification,
} from '@/lib/notifications/visual-rules';
import type { Notification } from '@/lib/notifications/types';

interface NotificationsState {
  notifications: Notification[];
  unreadCount: number;
  loading: boolean;
  latestNotification: Notification | null;
  toastQueue: Notification[];
  lastVisualPopupAt: number | null;
  dismissedRecommendationAt: Record<string, number>;
  isInitialized: boolean;

  fetchUnreadCount: () => Promise<number>;
  fetchNotifications: (category?: string, limit?: number) => Promise<void>;
  refresh: (category?: string) => Promise<void>;
  setupRealtime: (userId?: string) => Promise<void>;
  cleanupRealtime: () => void;
  reset: () => void;
  dismissLatestNotification: () => void;
  markVisualPopupShown: (notification: Notification) => void;
  dismissPopupNotification: (notification: Notification, suppressRecommendation?: boolean) => void;
  dismissNotification: (id: string) => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
}

let activeChannel: RealtimeChannel | null = null;
let activeUserId: string | null = null;
let isSettingUp = false;

export const useNotificationsStore = create<NotificationsState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  loading: false,
  latestNotification: null,
  toastQueue: [],
  lastVisualPopupAt: null,
  dismissedRecommendationAt: {},
  isInitialized: false,

  fetchUnreadCount: async () => {
    try {
      const count = await getUnreadNotificationCount();
      set({ unreadCount: count });
      return count;
    } catch (error) {
      console.error('[EventSocial Notifications] Failed to fetch unread count:', error);
      return get().unreadCount;
    }
  },

  fetchNotifications: async (category = 'all', limit = 20) => {
    set({ loading: true });
    try {
      const items = await getNotifications(category, limit);
      set({ notifications: items });
    } catch (error) {
      console.error('[EventSocial Notifications] Failed to fetch notifications:', error);
    } finally {
      set({ loading: false });
    }
  },

  refresh: async (category = 'all') => {
    set({ loading: true });
    try {
      const [items, count] = await Promise.all([
        getNotifications(category, 20),
        getUnreadNotificationCount(),
      ]);
      set({ notifications: items, unreadCount: count });
    } catch (error) {
      console.error('[EventSocial Notifications] Refresh failed:', error);
    } finally {
      set({ loading: false });
    }
  },

  setupRealtime: async (targetUserId?: string) => {
    let userId = targetUserId;
    if (!userId) {
      const supabase = createClient();
      const { data } = await supabase.auth.getUser();
      userId = data.user?.id;
    }

    if (!userId) {
      return;
    }

    if (activeChannel && activeUserId === userId) {
      return;
    }

    if (isSettingUp) {
      return;
    }

    isSettingUp = true;
    try {
      const supabase = createClient();

      if (activeChannel) {
        supabase.removeChannel(activeChannel);
        activeChannel = null;
        activeUserId = null;
      }

      const channel = supabase
        .channel(`notifications:${userId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            if (payload.eventType === 'INSERT') {
              const notification = payload.new as Notification;
              // Ignore rows inserted with scheduled, suppressed, expired, or dismissed status
              if (notification.status !== 'unread' && notification.status !== 'sent') {
                return;
              }

              set((state) => {
                // Client-side deduplication by id and dedupe_key
                const isDuplicateId = state.notifications.some((item) => item.id === notification.id);
                const dedupeKey = (notification as { dedupe_key?: string | null }).dedupe_key;
                const isDuplicateDedupe = Boolean(
                  dedupeKey &&
                  state.notifications.some(
                    (item) => (item as { dedupe_key?: string | null }).dedupe_key === dedupeKey
                  )
                );

                if (isDuplicateId || isDuplicateDedupe) {
                  return state;
                }

                const isToastDuplicate =
                  state.latestNotification?.id === notification.id ||
                  Boolean(
                    dedupeKey &&
                    (state.latestNotification as { dedupe_key?: string | null })?.dedupe_key === dedupeKey
                  );

                return {
                  latestNotification: isToastDuplicate ? state.latestNotification : notification,
                  toastQueue: isToastDuplicate
                    ? state.toastQueue
                    : enqueuePopupNotification(state.toastQueue, notification),
                  unreadCount: state.unreadCount + 1,
                  notifications: [
                    notification,
                    ...state.notifications.filter((item) => item.id !== notification.id),
                  ].slice(0, 50),
                };
              });
            } else if (payload.eventType === 'UPDATE') {
              const updated = payload.new as Notification;
              set((state) => {
                const prev = state.notifications.find((item) => item.id === updated.id);
                const wasScheduled = prev?.status === 'scheduled';
                const isNowUnread = updated.status === 'unread' || updated.status === 'sent';

                // Promoted from scheduled to unread (due notification promoted by engine)
                if (wasScheduled && isNowUnread) {
                  const dedupeKey = (updated as { dedupe_key?: string | null }).dedupe_key;
                  const isDuplicateDedupe = Boolean(
                    dedupeKey &&
                    state.notifications.some(
                      (item) =>
                        item.id !== updated.id &&
                        (item as { dedupe_key?: string | null }).dedupe_key === dedupeKey
                    )
                  );

                  return {
                    latestNotification: isDuplicateDedupe ? state.latestNotification : updated,
                    toastQueue: isDuplicateDedupe
                      ? state.toastQueue
                      : enqueuePopupNotification(state.toastQueue, updated),
                    unreadCount: state.unreadCount + 1,
                    notifications: isDuplicateDedupe
                      ? state.notifications
                      : [
                          updated,
                          ...state.notifications.filter((item) => item.id !== updated.id),
                        ].slice(0, 50),
                  };
                }

                // Standard status update
                const wasUnread = prev ? (prev.status === 'unread' || prev.status === 'sent') : false;
                let countDiff = 0;
                if (wasUnread && !isNowUnread) {
                  countDiff = -1;
                } else if (!wasUnread && isNowUnread) {
                  countDiff = 1;
                }

                const isDismissed = updated.status === 'dismissed';
                const isSuppressed = updated.status === 'suppressed' || updated.status === 'expired';

                return {
                  unreadCount: Math.max(0, state.unreadCount + countDiff),
                  notifications: state.notifications.map((item) =>
                    item.id === updated.id ? updated : item
                  ),
                  latestNotification:
                    state.latestNotification?.id === updated.id && (isDismissed || isSuppressed)
                      ? null
                      : state.latestNotification,
                  toastQueue:
                    isDismissed || isSuppressed
                      ? state.toastQueue.filter((item) => item.id !== updated.id)
                      : state.toastQueue,
                };
              });
            } else if (payload.eventType === 'DELETE') {
              const oldId = (payload.old as { id?: string })?.id;
              if (oldId) {
                set((state) => {
                  const deletedItem = state.notifications.find((item) => item.id === oldId);
                  const countDiff =
                    deletedItem?.status === 'unread' || deletedItem?.status === 'sent' ? -1 : 0;
                  return {
                    unreadCount: Math.max(0, state.unreadCount + countDiff),
                    notifications: state.notifications.filter((item) => item.id !== oldId),
                    latestNotification:
                      state.latestNotification?.id === oldId ? null : state.latestNotification,
                  };
                });
              }
            }
          }
        );

      channel.subscribe();
      activeChannel = channel;
      activeUserId = userId;
      set({ isInitialized: true });
    } finally {
      isSettingUp = false;
    }
  },

  cleanupRealtime: () => {
    if (activeChannel) {
      const supabase = createClient();
      supabase.removeChannel(activeChannel);
      activeChannel = null;
      activeUserId = null;
    }
    set({ isInitialized: false });
  },

  reset: () => {
    if (activeChannel) {
      const supabase = createClient();
      supabase.removeChannel(activeChannel);
      activeChannel = null;
      activeUserId = null;
    }
    set({
      notifications: [],
      unreadCount: 0,
      loading: false,
      latestNotification: null,
      toastQueue: [],
      lastVisualPopupAt: null,
      dismissedRecommendationAt: {},
      isInitialized: false,
    });
  },

  dismissLatestNotification: () => {
    set((state) => ({
      latestNotification: null,
      toastQueue: state.latestNotification
        ? state.toastQueue.filter((item) => item.id !== state.latestNotification?.id)
        : state.toastQueue,
    }));
  },

  markVisualPopupShown: (notification: Notification) => {
    if (!isVisualNotification(notification)) return;
    set({ lastVisualPopupAt: Date.now() });
  },

  dismissPopupNotification: (
    notification: Notification,
    suppressRecommendation = false
  ) => {
    set((state) => {
      const nextDismissed = { ...state.dismissedRecommendationAt };
      if (suppressRecommendation && isVisualNotification(notification)) {
        const key = getNotificationDedupeKey(notification) || notification.id;
        nextDismissed[key] = Date.now();
      }
      return {
        toastQueue: state.toastQueue.filter((item) => item.id !== notification.id),
        latestNotification:
          state.latestNotification?.id === notification.id
            ? null
            : state.latestNotification,
        dismissedRecommendationAt: nextDismissed,
      };
    });

    if (suppressRecommendation) {
      void recordNotificationInteraction(notification.id, 'dismiss');
    }
  },

  dismissNotification: async (id: string) => {
    const { notifications, unreadCount } = get();
    const notification = notifications.find((item) => item.id === id);
    const wasUnread = notification?.status === 'unread' || notification?.status === 'sent';

    set((state) => ({
      notifications: state.notifications.map((item) =>
        item.id === id
          ? {
              ...item,
              status: 'dismissed',
              dismissed_at: item.dismissed_at ?? new Date().toISOString(),
            }
          : item
      ),
      unreadCount: wasUnread ? Math.max(0, unreadCount - 1) : unreadCount,
      latestNotification: state.latestNotification?.id === id ? null : state.latestNotification,
    }));

    try {
      await dismissNotificationClient(id);
    } catch (error) {
      console.error('[EventSocial Notifications] Dismiss failed:', error);
    }
  },

  markRead: async (id: string) => {
    const { notifications } = get();
    const notification = notifications.find((item) => item.id === id);

    if (notification && notification.status === 'read') {
      return;
    }

    set((state) => ({
      notifications: state.notifications.map((item) =>
        item.id === id
          ? {
              ...item,
              status: 'read',
              read_at: item.read_at ?? new Date().toISOString(),
            }
          : item
      ),
      unreadCount: Math.max(0, state.unreadCount - 1),
    }));

    try {
      const success = await markNotificationRead(id);
      if (!success) {
        get().fetchUnreadCount();
      }
    } catch (error) {
      console.error('[EventSocial Notifications] Mark read failed:', error);
      get().fetchUnreadCount();
    }
  },

  markAllRead: async () => {
    const { unreadCount, notifications } = get();
    if (unreadCount === 0 && !notifications.some((n) => n.status === 'unread')) return;

    set((state) => ({
      notifications: state.notifications.map((notification) => ({
        ...notification,
        status: 'read',
        read_at: notification.read_at ?? new Date().toISOString(),
      })),
      unreadCount: 0,
    }));

    try {
      await markAllNotificationsRead();
    } catch (error) {
      console.error('[EventSocial Notifications] Mark all read failed:', error);
      get().fetchUnreadCount();
    }
  },
}));
