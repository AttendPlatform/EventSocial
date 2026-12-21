import Link from "next/link";
import { CalendarDays, MapPin, UserRound } from "lucide-react";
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
  const canAttend = eventStatus === "published" && !( "isEnded" in event && event.isEnded );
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
    <article className="group @container min-w-0 overflow-hidden rounded-2xl border border-neutral-200 bg-white p-2.5 shadow-sm transition-all duration-300 hover:border-violet-300 hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900 sm:p-3">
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
          <span className="absolute right-2 top-2 rounded-full bg-neutral-950/80 px-3 py-1.5 text-xs sm:text-sm font-semibold text-white shadow-sm backdrop-blur">
            {priceLabel ?? (participationModel === "registration" ? "Registration" : "Free")}
          </span>
        )}
        {category?.name && (
          <span className="absolute left-2 top-2 rounded-full bg-violet-200/90 px-3 py-1.5 text-xs sm:text-sm font-semibold uppercase text-violet-900 shadow-sm backdrop-blur">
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
          <h3 className="line-clamp-2 font-serif text-lg sm:text-xl font-semibold leading-snug text-neutral-900 group-hover:text-violet-700 dark:text-neutral-100 dark:group-hover:text-violet-300">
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
        <p className="mt-1 hidden line-clamp-2 text-sm leading-5 text-neutral-600 dark:text-neutral-400 @min-[380px]:block">
          {event.description}
        </p>
      )}

      {"organizerName" in event && event.organizerName && (
        <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
          <UserRound className="h-3.5 w-3.5 shrink-0 text-violet-500" />
          <span className="truncate">Hosted by <span className="font-semibold text-neutral-700 dark:text-neutral-300">{event.organizerName}</span></span>
        </div>
      )}

      {/* DATE + TIME */}
      <div className="mt-2 flex min-w-0 items-center gap-2 text-base font-medium text-neutral-800 dark:text-neutral-200">
        <CalendarDays className="h-3.5 w-3.5 shrink-0 text-violet-600 sm:h-4 sm:w-4" />
        <span className="truncate">{formattedDate}</span>
      </div>

      {/* LOCATION */}
      <div className="mt-1.5 flex min-w-0 items-center gap-2 text-base font-medium text-neutral-800 dark:text-neutral-200">
        <MapPin className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 text-neutral-400" />
        <span className="truncate">
          {event.is_online
            ? "Online event"
            : [event.city, event.state].filter(Boolean).join(", ") || ("venue_name" in event && event.venue_name ? event.venue_name : "Location TBA")}
        </span>
      </div>
      {"distanceKm" in event && typeof event.distanceKm === "number" && Number.isFinite(event.distanceKm) && (
        <p className="mt-1 text-[11px] font-medium text-violet-700 dark:text-violet-400">
          {event.distanceKm < 1 ? "Less than 1 km away" : `${event.distanceKm.toFixed(event.distanceKm < 10 ? 1 : 0)} km away`}
        </p>
      )}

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

        {viewerStatus === "attended" ? (
          <span className="shrink-0 rounded-full bg-emerald-50 px-3.5 py-2.5 text-base font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">Attended</span>
        ) : viewerStatus === "attending" || viewerStatus === "registered" || viewerStatus === "ticketed" ? (
          <span className="shrink-0 rounded-full bg-violet-50 px-3.5 py-2.5 text-base font-semibold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">Attending</span>
        ) : canAttend ? (
          <Link
            href={`/events/${event.id}`}
            className="shrink-0 rounded-full bg-violet-600 px-4 py-2.5 text-base font-semibold text-white shadow-sm transition duration-200 hover:bg-violet-700 hover:shadow-md active:scale-95"
          >
            {actionLabel}
          </Link>
        ) : (
          <span className="shrink-0 rounded-full bg-neutral-100 px-3.5 py-2.5 text-base font-semibold text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
            Event ended
          </span>
        )}
      </div>
    </article>
  );
}
export default EventCard;
