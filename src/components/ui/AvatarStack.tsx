
"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { OptimizedImage } from "@/components/ui/OptimizedImage";

export type PublicAttendee = {
  user_id: string | null;
  name: string | null;
  profile_display_name: string | null;
  profile_avatar_url: string | null;
  profile_username: string | null;
};

type Props = {
  eventId: string;
  fallbackCount?: number | null;
  label?: string;
  initialAttendees?: PublicAttendee[];
  compact?: boolean;
  hideEmptyLabel?: boolean;
};

const EMPTY_ATTENDEES: PublicAttendee[] = [];

const attendeeCache = new Map<string, PublicAttendee[]>();
const pendingRequests = new Map<string, Promise<PublicAttendee[]>>();

export function invalidateAttendeeCache(eventId?: string) {
  if (eventId) {
    attendeeCache.delete(eventId);
    pendingRequests.delete(eventId);
  } else {
    attendeeCache.clear();
    pendingRequests.clear();
  }
}

export default function AvatarStack({
  eventId,
  fallbackCount = 0,
  label = "attending",
  initialAttendees = EMPTY_ATTENDEES,
  compact = false,
  hideEmptyLabel = false,
}: Props) {
  const [attendees, setAttendees] = useState<PublicAttendee[]>(() => {
    if (initialAttendees.length > 0) {
      return initialAttendees;
    }
    return eventId ? attendeeCache.get(eventId) ?? EMPTY_ATTENDEES : EMPTY_ATTENDEES;
  });

  const [fetchedCount, setFetchedCount] = useState(0);

  useEffect(() => {
    if (eventId && initialAttendees.length > 0) {
      attendeeCache.set(eventId, initialAttendees);
    }
  }, [eventId, initialAttendees]);

  useEffect(() => {
    if (!eventId) return;

    if (initialAttendees.length > 0) return;

    let active = true;

    if (attendeeCache.has(eventId)) {
      const cached = attendeeCache.get(eventId)!;
      queueMicrotask(() => {
        if (!active) return;
        setAttendees(cached);
        setFetchedCount(cached.length);
      });
      return () => {
        active = false;
      };
    }

    async function loadAttendees() {
      try {
        let request = pendingRequests.get(eventId);
        if (!request) {
          const fetchPromise = (async (): Promise<PublicAttendee[]> => {
            try {
              const supabase = createClient();
              const { data, error } = await supabase
                .from("public_event_attendees")
                .select(
                  "user_id,name,profile_display_name,profile_avatar_url,profile_username"
                )
                .eq("event_id", eventId)
                .limit(5);

              if (error || !data) return EMPTY_ATTENDEES;
              return data as PublicAttendee[];
            } catch {
              return EMPTY_ATTENDEES;
            } finally {
              pendingRequests.delete(eventId);
            }
          })();

          pendingRequests.set(eventId, fetchPromise);
          request = fetchPromise;
        }

        const data = await request;
        if (!active || !data) return;

        attendeeCache.set(eventId, data);
        setAttendees(data);
        setFetchedCount(data.length);
      } catch {
        // Fallback gracefully if public_event_attendees view is not present
      }
    }

    void loadAttendees();

    return () => {
      active = false;
    };
  }, [eventId, fallbackCount, initialAttendees.length]);

  const resolvedAttendees = initialAttendees.length > 0 ? initialAttendees : attendees;
  const count = Math.max(fetchedCount, fallbackCount ?? 0, resolvedAttendees.length);
  const visibleAttendees = resolvedAttendees.slice(0, 4);
  const displayedAttendees = compact ? visibleAttendees.slice(0, 3) : visibleAttendees;

  return (
    <div className={`flex min-w-0 items-center ${compact ? "gap-1.5" : "gap-2"}`}>
      {displayedAttendees.length > 0 && (
        <div className={`flex shrink-0 ${compact ? "-space-x-1.5" : "-space-x-2"}`}>
          {displayedAttendees.map((attendee, index) => {
            const name =
              attendee.profile_display_name ||
              attendee.name ||
              attendee.profile_username ||
              "Attendee";

            return (
              <div
                key={`${attendee.user_id ?? name}-${index}`}
                title={name}
                className={`flex items-center justify-center overflow-hidden rounded-full border-2 border-white bg-violet-100 font-semibold text-violet-700 ${
                  compact
                    ? "h-5 w-5 sm:h-6 sm:w-6 text-[8px] sm:text-[9px]"
                    : "h-7 w-7 text-[10px]"
                }`}
              >
                {attendee.profile_avatar_url ? (
                  <OptimizedImage
                    src={attendee.profile_avatar_url}
                    alt=""
                    width={28}
                    height={28}
                    sizes="28px"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  name.trim().charAt(0).toUpperCase()
                )}
              </div>
            );
          })}
        </div>
      )}

      {!(hideEmptyLabel && count === 0) && (
        <span className={`truncate text-neutral-500 ${compact ? "text-[10px] sm:text-xs" : "text-xs"}`}>
          {count > 0 ? `${count.toLocaleString()} ${label}` : "Be the first to join"}
        </span>
      )}
    </div>
  );
}
