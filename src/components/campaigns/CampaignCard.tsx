import Link from "next/link";
import { ArrowRight, CalendarDays, ExternalLink, MapPin, Sparkles, Users } from "lucide-react";
import SaveButton from "@/components/ui/SaveButton";
import AvatarStack from "@/components/ui/AvatarStack";
import { OptimizedImage } from "@/components/ui/OptimizedImage";
import type { Campaign } from "@/types/home";
import {
  type CampaignCardData,
  type CampaignCardProps,
  formatCampaignParticipants,
  getCampaignCtaLabel,
  getCampaignParentEvent,
  getCampaignParticipantCount,
  getCampaignTemplate,
} from "@/types/campaigns";
import { formatDate } from "@/lib/utils/home-helpers";

type UnifiedCampaignCardProps = Partial<CampaignCardProps> & {
  campaign: CampaignCardData | Campaign;
};

export function CampaignCard({
  campaign,
  className = "",
  layout = "vertical",
  ctaVariant = "default",
  showParentEvent = true,
  showSaveButton = true,
  showParticipantBadge = true,
  isSaved = false,
  onSaveToggle,
  onClick,
}: UnifiedCampaignCardProps) {
  const normalizedCampaign = campaign as CampaignCardData;
  const parentEvent = getCampaignParentEvent(normalizedCampaign);
  const template = getCampaignTemplate(normalizedCampaign);
  const participantCount = getCampaignParticipantCount(normalizedCampaign);

  const previewImage = template?.asset_url || parentEvent?.cover_image;
  const artworkWidth = template?.width && template.width > 0 ? template.width : parentEvent?.cover_width && parentEvent.cover_width > 0 ? parentEvent.cover_width : 1600;
  const artworkHeight = template?.height && template.height > 0 ? template.height : parentEvent?.cover_height && parentEvent.cover_height > 0 ? parentEvent.cover_height : 1000;
  const artworkRatio = Math.min(1.8, Math.max(0.62, artworkWidth / artworkHeight));
  const categoryName = parentEvent?.category?.name || "Campaign";
  const ctaLabel = getCampaignCtaLabel(ctaVariant);

  const descriptionText = campaign.description;
  const formattedDate = parentEvent?.start_at
    ? (() => {
        const date = new Date(parentEvent.start_at);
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

  if (layout === "horizontal") {
    return (
      <article
        onClick={onClick}
        className={`group relative flex flex-row overflow-hidden rounded-2xl border border-neutral-200 bg-white p-2.5 shadow-sm transition-all duration-300 hover:border-violet-300 hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900 sm:p-3 ${className}`}
      >
        {/* LEFT COLUMN: ARTWORK PREVIEW */}
        <div className="relative w-36 max-h-[420px] shrink-0 self-center overflow-hidden rounded-xl bg-violet-800 sm:w-52 md:w-60"
          style={{ aspectRatio: String(artworkRatio) }}>
          <Link
            href={`/campaign/${campaign.slug}`}
            className="block h-full w-full"
            tabIndex={-1}
            aria-label={`View campaign ${campaign.title}`}
          >
            {previewImage ? (
              <OptimizedImage
                src={previewImage}
                alt={campaign.title}
                fill
                sizes="(max-width: 640px) 144px, (max-width: 1024px) 208px, 240px"
                className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-[1.02]"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-violet-800 text-white font-medium text-xs">
                <Sparkles className="h-6 w-6 sm:h-8 sm:w-8 text-violet-300" />
              </div>
            )}
          </Link>

          {/* TOP-LEFT CATEGORY BADGE */}
          <span className="absolute left-2 top-2 z-10 max-w-[calc(100%-1rem)] truncate rounded-full border border-violet-200/70 bg-violet-100/95 px-2.5 py-1 text-[10px] font-semibold uppercase text-violet-900 shadow-sm backdrop-blur dark:border-violet-200/25 dark:bg-violet-950/90 dark:text-violet-100 sm:left-3 sm:top-3 sm:px-3 sm:text-xs">
            {categoryName}
          </span>

          {/* TOP-RIGHT BOOKMARK */}
          {showSaveButton && (
            <div className="absolute right-1.5 top-1.5 sm:right-2.5 sm:top-2.5 z-10">
              <SaveButton
                targetId={campaign.id}
                targetType="campaign"
                initialSaved={isSaved}
                variant="overlay"
              />
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: DETAILS & ACTIONS */}
        <div className="flex min-w-0 flex-1 flex-col justify-between py-1 pl-3 sm:py-2 sm:pl-5">
          <div>
            <h3 className="line-clamp-2 font-serif text-base sm:text-lg font-semibold leading-snug text-neutral-900 group-hover:text-violet-700 dark:text-neutral-100 dark:group-hover:text-violet-300">
              <Link href={`/campaign/${campaign.slug}`} className="hover:underline">
                {campaign.title}
              </Link>
            </h3>

            {descriptionText && (
              <p className="mt-1.5 line-clamp-3 text-xs sm:text-sm leading-5 text-neutral-600 dark:text-neutral-300">
                {descriptionText}
              </p>
            )}

            {/* DATE & TIME */}
            {parentEvent?.start_at && (
              <div className="mt-2 flex items-center gap-2 text-xs sm:text-sm text-neutral-600 dark:text-neutral-300">
                <CalendarDays className="h-3.5 w-3.5 shrink-0 text-violet-600 dark:text-violet-400" />
                <span className="truncate">{formattedDate}</span>
              </div>
            )}

            {/* LOCATION */}
            {(parentEvent?.city || parentEvent?.venue_name || parentEvent?.is_online) && (
              <div className="mt-1 flex items-center gap-2 text-xs sm:text-sm text-neutral-600 dark:text-neutral-300">
                <MapPin className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 text-neutral-400" />
                <span className="truncate">
                  {parentEvent.is_online
                    ? "Online"
                    : [parentEvent.venue_name, parentEvent.city].filter(Boolean).join(", ")}
                </span>
              </div>
            )}
          </div>

          {/* FOOTER: ATTENDEES/PARTICIPANTS + PARTICIPATE CTA */}
          <div className="mt-3 flex flex-col items-stretch gap-2 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
            <div className="min-w-0 w-full">
              {parentEvent?.id ? (
                <AvatarStack
                  eventId={parentEvent.id}
                  fallbackCount={participantCount}
                  label="attending"
                  compact
                  hideEmptyLabel
                />
              ) : (
                <div className="flex items-center gap-1 text-[10px] sm:text-xs text-neutral-500">
                  <Users className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-neutral-400" />
                  <span>{formatCampaignParticipants(participantCount)}</span>
                </div>
              )}
            </div>

            <Link
              href={`/campaign/${campaign.slug}`}
              className="flex min-h-10 w-full items-center justify-center rounded-full bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 active:scale-[0.99] sm:text-base"
            >
              {ctaLabel}
            </Link>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      onClick={onClick}
      className={`group relative flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-violet-300 hover:shadow-xl hover:shadow-violet-500/10 focus-within:ring-2 focus-within:ring-violet-500 focus-within:ring-offset-2 dark:border-neutral-800 dark:bg-neutral-900 dark:focus-within:ring-offset-neutral-950 ${className}`}
    >
      {/* ARTWORK PREVIEW */}
      <div className="relative w-full overflow-hidden bg-neutral-100 dark:bg-neutral-800"
        style={{ aspectRatio: String(artworkRatio), maxWidth: `min(100%, ${420 * artworkRatio}px)`, marginInline: "auto" }}>
        <Link
          href={`/campaign/${campaign.slug}`}
          className="block h-full w-full"
          tabIndex={-1}
          aria-hidden="true"
        >
          {previewImage ? (
            <OptimizedImage
              src={previewImage}
              alt={campaign.title}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
              className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="flex h-full items-center justify-center bg-gradient-to-br from-violet-50 via-white to-violet-100 dark:from-violet-950 dark:via-neutral-900 dark:to-violet-900">
              <Sparkles className="h-10 w-10 text-violet-300" />
            </div>
          )}
        </Link>

        {/* TOP LEFT BADGE */}
        <div className="absolute left-3 top-3 z-10 flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-violet-700 shadow-sm backdrop-blur">
          <Sparkles className="h-3 w-3 text-violet-500" />
          <span>{ctaLabel}</span>
        </div>

        {/* TOP RIGHT SAVE BUTTON */}
        {showSaveButton && (
          <div className="absolute right-3 top-3 z-10">
            <SaveButton
              targetId={campaign.id}
              targetType="campaign"
              initialSaved={isSaved}
            />
          </div>
        )}

        {/* BOTTOM PARTICIPANT BADGE OVERLAY */}
        {showParticipantBadge && (
          <div className="absolute bottom-3 left-3 z-10 flex items-center gap-1.5 rounded-full bg-neutral-900/80 px-2.5 py-1 text-[11px] font-medium text-white shadow-sm backdrop-blur">
            <Users className="h-3 w-3 text-violet-300" />
            <span>{formatCampaignParticipants(participantCount)}</span>
          </div>
        )}
      </div>

      {/* CONTENT / DETAILS */}
      <div className="flex flex-1 flex-col p-5">
        <span className="text-xs font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400">
          {categoryName}
        </span>

        <h3 className="mt-2 line-clamp-2 text-lg font-bold tracking-tight text-neutral-900 group-hover:text-violet-700 dark:text-neutral-100 dark:group-hover:text-violet-300">
          <Link href={`/campaign/${campaign.slug}`} className="hover:underline">
            {campaign.title}
          </Link>
        </h3>

        {/* EXPLICIT PARENT EVENT LINK */}
        {showParentEvent && parentEvent && (
          <div className="mt-2 flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-300">
            <span className="font-medium text-neutral-400">For:</span>
            <Link
              href={`/events/${parentEvent.id}`}
              className="inline-flex items-center gap-1 font-semibold text-violet-700 hover:text-violet-800 hover:underline dark:text-violet-400 dark:hover:text-violet-300"
              title={`View parent event: ${parentEvent.title}`}
            >
              <span className="max-w-[200px] truncate sm:max-w-[240px]">
                {parentEvent.title}
              </span>
              <ExternalLink className="h-3 w-3 flex-shrink-0" />
            </Link>
          </div>
        )}

        {/* EVENT TIME & LOCATION IF AVAILABLE */}
        {parentEvent && (
          <div className="mt-4 space-y-1.5 text-xs text-neutral-500">
            {parentEvent.start_at && (
              <div className="flex items-center gap-2">
                <CalendarDays className="h-3.5 w-3.5 text-neutral-400" />
                <span>{formatDate(parentEvent.start_at)}</span>
              </div>
            )}
            {(parentEvent.city || parentEvent.venue_name || parentEvent.is_online) && (
              <div className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 text-neutral-400" />
                <span className="truncate">
                  {parentEvent.is_online
                    ? "Online"
                    : [parentEvent.venue_name, parentEvent.city]
                        .filter(Boolean)
                        .join(", ")}
                </span>
              </div>
            )}
          </div>
        )}

        {/* PRIMARY CTA */}
        <div className="mt-auto pt-5">
          <Link
            href={`/campaign/${campaign.slug}`}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white transition hover:bg-violet-700 group-hover:shadow-md"
          >
            <span>{ctaLabel}</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>
    </article>
  );
}
export default CampaignCard;
