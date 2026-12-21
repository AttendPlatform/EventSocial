"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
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
  priority = false,
  animationDelayMs = 0,
}: {
  event: Event | DiscoverEvent;
  initialSaved?: boolean;
  refreshOnToggle?: boolean;
  friendsAttending?: FriendAttendingSummary[];
  priority?: boolean;
  animationDelayMs?: number;
}) {
  const router = useRouter();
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

  const cardImage = "cover_card_image" in event && event.cover_card_image ? event.cover_card_image : event.cover_image;
  const hasAttendees = (event.participant_count ?? 0) > 0;
  const sourceRatio = "cover_width" in event && event.cover_width && event.cover_height && event.cover_width > 0 && event.cover_height > 0 ? event.cover_width / event.cover_height : 1.6;
  const imageRatio = Math.min(1.8, Math.max(0.62, sourceRatio));
  const blurDataURL = "cover_blur" in event && typeof event.cover_blur === "string" ? event.cover_blur : undefined;
  const categoryTint = (() => {
    const value = category?.slug || category?.name || event.id;
    let hash = 0;
    for (let index = 0; index < value.length; index += 1) hash = (hash * 31 + value.charCodeAt(index)) | 0;
    const tints = ["#5B21B6", "#6D28D9", "#4338CA", "#7E22CE", "#4C1D95", "#6B3FA0"];
    return tints[Math.abs(hash) % tints.length];
  })();
  const warmEventPage = () => router.prefetch(`/events/${event.id}`);
  const resolvedInitialSaved = initialSaved || ("isSaved" in event && event.isSaved === true);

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
    <article className="group @container min-w-0 overflow-hidden rounded-2xl border border-neutral-200 bg-white p-2.5 shadow-sm transition-[opacity,transform,border-color,box-shadow] duration-300 animate-[event-card-in_320ms_ease-out_both] hover:border-violet-300 hover:shadow-md active:scale-[0.98] dark:border-neutral-800 dark:bg-neutral-900 sm:p-3 [content-visibility:auto] [contain-intrinsic-size:auto_470px]"
      style={{ animationDelay: `${animationDelayMs}ms` }}>
      {/* COVER */}
      <Link
        href={`/events/${event.id}`}
        className="relative block w-full overflow-hidden rounded-xl bg-neutral-100"
        style={{ backgroundColor: categoryTint, aspectRatio: String(imageRatio), maxWidth: `min(100%, ${420 * imageRatio}px)`, marginInline: "auto" }}
        aria-label={`View ${event.title}`}
        onPointerDown={warmEventPage}
        onTouchStart={warmEventPage}
      >
        {cardImage ? (
          <OptimizedImage
            src={cardImage}
            alt={event.title}
            fill
            sizes="(max-width: 640px) calc(100vw - 32px), (max-width: 1024px) 620px, 640px"
            priority={priority}
            placeholder={blurDataURL ? "blur" : "empty"}
            blurDataURL={blurDataURL}
            className="h-full w-full object-cover transition-opacity duration-300 [@media(hover:hover)]:transition-transform [@media(hover:hover)]:duration-500 [@media(hover:hover)]:group-hover:scale-105"
          />
        ) : (
          <div className="relative flex h-full w-full items-center justify-center overflow-hidden" style={{ background: `linear-gradient(135deg, ${categoryTint}, #17112b)` }}><div className="absolute -right-10 -top-14 h-48 w-48 rounded-full border border-white/10" /><div className="absolute -bottom-20 -left-12 h-56 w-56 rounded-full border border-white/10" /><div className="absolute inset-0 bg-gradient-to-br from-white/10 via-transparent to-black/25" /><div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-white/20 bg-white/10 text-2xl font-semibold text-white/80 backdrop-blur-sm">{(category?.name || event.title).trim().charAt(0).toUpperCase()}</div></div>
        )}

        {(participationModel === "free" || participationModel === "registration" || priceLabel) && (
          <span className="absolute right-2 top-2 rounded-full bg-neutral-950/80 px-3 py-1.5 text-xs sm:text-sm font-semibold text-white shadow-sm backdrop-blur">
            {priceLabel ?? (participationModel === "registration" ? "Registration" : "Free")}
          </span>
        )}
        {category?.name && (
          <span className="absolute left-2 top-2 rounded-full border border-violet-200/70 bg-violet-100/95 px-3 py-1.5 text-xs font-semibold uppercase text-violet-900 shadow-sm backdrop-blur dark:border-violet-200/25 dark:bg-violet-950/90 dark:text-violet-100 sm:text-sm">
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

        <div className="mr-1 -mt-0.5 shrink-0">
          <SaveButton
            targetId={event.id}
            targetType="event"
            initialSaved={resolvedInitialSaved}
            refreshOnToggle={refreshOnToggle}
          />
        </div>
      </div>

      {/* DESCRIPTION */}
      {event.description && (
        <p className="mt-1 hidden line-clamp-2 text-sm leading-5 text-neutral-600 dark:text-neutral-400 @min-[520px]:block">
          {event.description}
        </p>
      )}

      {/* DATE + TIME */}
      <div className="mt-2 flex min-w-0 items-center gap-2 text-sm font-normal text-neutral-600 dark:text-neutral-400">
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
      <div className={`mt-2 flex items-center justify-between gap-2 border-t border-neutral-100 pt-1.5 dark:border-neutral-800 ${!hasAttendees ? "@max-[380px]:flex-col @max-[380px]:items-stretch" : ""}`} >
        <div className="min-w-0 flex-1">
          <AvatarStack
            eventId={event.id}
            fallbackCount={event.participant_count ?? 0}
            label="attending"
            compact
          />
        </div>

        {viewerStatus === "attended" ? (
          <span className="shrink-0 rounded-full bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">Attended</span>
        ) : viewerStatus === "attending" || viewerStatus === "registered" || viewerStatus === "ticketed" ? (
          <span className="shrink-0 rounded-full bg-violet-50 px-3.5 py-2.5 text-sm font-medium text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">Attending</span>
        ) : canAttend ? (
          <Link
            href={`/events/${event.id}`}
            className={`shrink-0 rounded-full bg-violet-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition duration-200 hover:bg-violet-700 hover:shadow-md active:scale-95 ${!hasAttendees ? "@max-[380px]:w-full @max-[380px]:text-center" : ""}`}
          >
            {actionLabel}
          </Link>
        ) : (
          <span className="shrink-0 rounded-full bg-neutral-100 px-3.5 py-2.5 text-sm font-medium text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
            Event ended
          </span>
        )}
      </div>
    </article>
  );
}
export default EventCard;
