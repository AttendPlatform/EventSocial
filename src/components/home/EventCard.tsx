import Link from "next/link";
import { CalendarDays, MapPin } from "lucide-react";
import type { Event } from "@/types/home";
import type { DiscoverEvent } from "@/services/discover.service";
import type { FriendAttendingSummary } from "@/types/social";
import {
  getCategory,
} from "@/lib/utils/home-helpers";
import AvatarStack from "@/components/ui/AvatarStack";
import SaveButton from "@/components/ui/SaveButton";
import { OptimizedImage } from "@/components/ui/OptimizedImage";
import { FriendsAttendingBadge } from "@/components/social";
import { getCurrencySymbol } from "@/types/events";

export function EventCard({
  event,
  initialSaved = false,
  refreshOnToggle = false,
  friendsAttending,
}: {
  event: Event | DiscoverEvent;
  initialSaved?: boolean;
  refreshOnToggle?: boolean;
  friendsAttending?: FriendAttendingSummary[];
}) {
  const category = "category" in event && event.category ? event.category : getCategory(event as Event);
  const eventStatus = "status" in event ? event.status : "published";
  const eventEndAt = "end_at" in event ? event.end_at : null;
  const eventEndTime = new Date(eventEndAt || event.start_at || "").getTime();
  const canAttend = eventStatus === "published" && Number.isFinite(eventEndTime) && eventEndTime > Date.now();
  const viewerStatus = "viewerStatus" in event ? event.viewerStatus : null;
  const participationModel = "participation_model" in event ? event.participation_model : "free";
  const participationConfig = "participation_config" in event && event.participation_config && typeof event.participation_config === "object"
    ? event.participation_config as Record<string, unknown>
    : {};
  const ticketPrice = typeof participationConfig.ticket_price === "number" ? participationConfig.ticket_price : null;
  const currency = typeof participationConfig.currency === "string" ? participationConfig.currency : "NGN";
  const priceLabel = participationModel === "paid" && ticketPrice !== null
    ? `${getCurrencySymbol(currency)}${ticketPrice.toLocaleString("en-NG")}`
    : null;
  const actionLabel = viewerStatus === "attended"
    ? "Attended"
    : viewerStatus === "attending" || viewerStatus === "registered" || viewerStatus === "ticketed"
      ? "Attending"
      : participationModel === "paid"
        ? "Get tickets"
        : participationModel === "registration"
          ? "Register"
          : participationModel === "external"
            ? "Join event"
            : "Attend";

  const formattedDate = event.start_at
    ? (() => {
        const date = new Date(event.start_at);

        if (Number.isNaN(date.getTime())) return "Date TBA";

        return date.toLocaleString("en-NG", {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });
      })()
    : "Date TBA";

  return (
    <article className="group min-w-0 overflow-hidden rounded-2xl border border-neutral-200 bg-white p-2.5 shadow-sm transition-all duration-300 hover:border-violet-300 hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900 sm:p-3">
      {/* COVER */}
      <Link
        href={`/events/${event.id}`}
        className="relative block aspect-square overflow-hidden rounded-xl bg-violet-800"
        aria-label={`View ${event.title}`}
      >
        {event.cover_image ? (
          <OptimizedImage
            src={event.cover_image}
            alt={event.title}
            fill
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-violet-800" />
        )}

        {(participationModel === "free" || participationModel === "registration" || priceLabel) && (
          <span className="absolute right-2 top-2 rounded-full bg-neutral-950/80 px-2 py-0.5 text-[9px] font-semibold text-white shadow-sm backdrop-blur">
            {priceLabel ?? (participationModel === "registration" ? "Registration" : "Free")}
          </span>
        )}
        {category?.name && (
          <span className="absolute left-2 top-2 rounded-full bg-violet-200/90 px-2 py-0.5 text-[9px] sm:text-[10px] font-semibold uppercase text-violet-900 shadow-sm backdrop-blur">
            {category.name}
          </span>
        )}
      </Link>

      {/* TITLE + BOOKMARK */}
      <div className="mt-2 flex min-w-0 items-start justify-between gap-1">
        <Link
          href={`/events/${event.id}`}
          className="min-w-0 flex-1"
        >
          <h3 className="line-clamp-2 font-serif text-xs sm:text-sm font-bold leading-tight text-neutral-900 group-hover:text-violet-700 dark:text-neutral-100 dark:group-hover:text-violet-300">
            {event.title}
          </h3>
        </Link>

        <div className="-mr-1 -mt-0.5 shrink-0">
          <SaveButton
            targetId={event.id}
            targetType="event"
            initialSaved={initialSaved}
            refreshOnToggle={refreshOnToggle}
          />
        </div>
      </div>

      {/* DESCRIPTION */}
      {event.description && (
        <p className="mt-0.5 line-clamp-2 text-[10px] sm:text-xs leading-4 text-neutral-500 dark:text-neutral-400">
          {event.description}
        </p>
      )}

      {/* DATE + TIME */}
      <div className="mt-1 flex min-w-0 items-center gap-1 text-[10px] sm:text-xs text-neutral-500">
        <CalendarDays className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 text-neutral-400" />
        <span className="truncate">{formattedDate}</span>
      </div>

      {/* LOCATION */}
      <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[10px] sm:text-xs text-neutral-500">
        <MapPin className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 text-neutral-400" />
        <span className="truncate">
          {event.is_online
            ? "Online event"
            : [event.city, event.state].filter(Boolean).join(", ") || ("venue_name" in event && event.venue_name ? event.venue_name : "Location TBA")}
        </span>
      </div>

      {friendsAttending && friendsAttending.length > 0 && (
        <div className="mt-1.5">
          <FriendsAttendingBadge friends={friendsAttending} compact />
        </div>
      )}

      {/* ATTENDEES + ATTEND ACTION */}
      <div className="mt-2 flex items-center justify-between gap-1 border-t border-neutral-100 pt-1.5 dark:border-neutral-800">
        <div className="min-w-0 flex-1">
          <AvatarStack
            eventId={event.id}
            fallbackCount={event.participant_count ?? 0}
            label="attending"
            compact
          />
        </div>

        {viewerStatus === "attended" ? (\n          <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">Attended</span>\n        ) : viewerStatus === "attending" || viewerStatus === "registered" || viewerStatus === "ticketed" ? (\n          <span className="shrink-0 rounded-full bg-violet-50 px-2.5 py-1 text-[10px] font-semibold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">Attending</span>\n        ) : canAttend ? (
          <Link
            href={`/events/${event.id}`}
            className="shrink-0 rounded-full bg-violet-600 px-2.5 sm:px-3 py-1 text-[10px] sm:text-[11px] font-semibold text-white shadow-sm transition hover:bg-violet-700"
          >
            {actionLabel}
          </Link>
        ) : (
          <span className="shrink-0 rounded-full bg-neutral-100 px-2.5 py-1 text-[10px] font-semibold text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
            Event ended
          </span>
        )}
      </div>
    </article>
  );
}
export default EventCard;
