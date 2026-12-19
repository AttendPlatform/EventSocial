export function EventCardSkeleton() {
  return (
    <div className="discover-skeleton-shimmer animate-pulse min-w-0 overflow-hidden rounded-2xl border border-neutral-200 bg-white p-2.5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900 sm:p-3" aria-hidden="true">
      <div className="aspect-square rounded-xl bg-neutral-100 dark:bg-neutral-800" />
      <div className="mt-2 flex items-start justify-between gap-2">
        <div className="flex-1 space-y-2">
          <div className="h-5 w-4/5 rounded bg-neutral-100 dark:bg-neutral-800" />
          <div className="h-5 w-3/5 rounded bg-neutral-100 dark:bg-neutral-800" />
        </div>
        <div className="h-8 w-8 shrink-0 rounded-full bg-neutral-100 dark:bg-neutral-800" />
      </div>
      <div className="mt-3 h-4 w-3/4 rounded bg-neutral-100 dark:bg-neutral-800" />
      <div className="mt-2 h-4 w-2/3 rounded bg-neutral-100 dark:bg-neutral-800" />
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-neutral-100 pt-2 dark:border-neutral-800">
        <div className="h-7 w-2/5 rounded-full bg-neutral-100 dark:bg-neutral-800" />
        <div className="h-10 w-24 rounded-full bg-neutral-100 dark:bg-neutral-800" />
      </div>
    </div>
  );
}

export function CampaignCardSkeleton() {
  return (
    <div className="discover-skeleton-shimmer animate-pulse flex min-w-0 flex-row overflow-hidden rounded-2xl border border-neutral-200 bg-white p-2.5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900 sm:p-3" aria-hidden="true">
      <div className="aspect-square w-28 shrink-0 rounded-xl bg-neutral-100 dark:bg-neutral-800 sm:w-44 md:w-52" />
      <div className="flex min-w-0 flex-1 flex-col justify-between pl-2.5 sm:pl-4">
        <div className="space-y-2">
          <div className="h-4 w-3/4 rounded bg-neutral-100 dark:bg-neutral-800 sm:h-5" />
          <div className="h-3 w-full rounded bg-neutral-100 dark:bg-neutral-800" />
          <div className="h-3 w-1/2 rounded bg-neutral-100 dark:bg-neutral-800" />
          <div className="h-3 w-2/3 rounded bg-neutral-100 dark:bg-neutral-800" />
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-neutral-100 pt-2 dark:border-neutral-800">
          <div className="h-4 w-2/5 rounded bg-neutral-100 dark:bg-neutral-800" />
          <div className="h-7 w-20 rounded-full bg-neutral-100 dark:bg-neutral-800" />
        </div>
      </div>
    </div>
  );
}

type SkeletonKind = "event" | "campaign";
type SkeletonLayout = "feed" | "carousel" | "stacked-carousel";

export function DiscoverCardSkeletons({
  kind,
  count = 3,
  layout = "feed",
}: {
  kind: SkeletonKind;
  count?: number;
  layout?: SkeletonLayout;
}) {
  const Skeleton = kind === "event" ? EventCardSkeleton : CampaignCardSkeleton;

  if (layout === "stacked-carousel" && kind === "campaign") {
    return (
      <div data-horizontal-strip className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="w-full min-w-full shrink-0 snap-start">
          <div className="flex flex-col gap-3 sm:gap-4">
            {Array.from({ length: count }, (_, index) => <CampaignCardSkeleton key={index} />)}
          </div>
        </div>
      </div>
    );
  }

  if (layout === "carousel") {
    return (
      <div data-horizontal-strip className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="w-[min(88vw,600px)] shrink-0 snap-start sm:w-[min(68vw,620px)]">
            <Skeleton />
          </div>
        ))}
      </div>
    );
  }

  const layoutClass = kind === "campaign"
    ? "flex flex-col gap-3 sm:gap-4"
    : "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3";
  return <div className={layoutClass}>{Array.from({ length: count }, (_, index) => <Skeleton key={index} />)}</div>;
}
