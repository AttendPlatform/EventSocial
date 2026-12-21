"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, Sparkles, X } from "lucide-react";
import {
  getActiveBannersAction,
  trackBannerClickAction,
  trackBannerImpressionAction,
} from "@/app/actions/promotions";
import {
  BANNER_DISMISSED_STORAGE_KEY,
  BANNER_IMPRESSION_COUNT_KEY,
  BANNER_TRACKED_IMPRESSIONS_KEY,
  readPromotionSessionMap,
  subscribePromotionSessionStorage,
  writePromotionSessionMap,
} from "@/lib/utils/promotion-session";
import {
  isSafeBannerDestinationUrl,
  resolveBannerImages,
  sortBannersByPriority,
} from "@/lib/validations/promotions";
import type { BannerPlacement, PromotionalBannerRecord } from "@/types/promotions";

function readSessionSnapshot(key: string): string {
  try {
    return window.sessionStorage.getItem(key) ?? "{}";
  } catch {
    return "{}";
  }
}

interface PromotionalBannerSlotProps {
  placement: Exclude<BannerPlacement, "both">;
  initialBanners?: PromotionalBannerRecord[];
  sessionViewCap?: number;
}

export function PromotionalBannerSlot({
  placement,
  initialBanners,
  sessionViewCap = 5,
}: PromotionalBannerSlotProps) {
  const [fetchedBanners, setFetchedBanners] = useState<PromotionalBannerRecord[]>(
    []
  );
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});
  const [bannerState, setBannerState] = useState<{ scopeKey: string; index: number }>({
    scopeKey: "",
    index: 0,
  });
  const trackedImpressionRef = useRef<Set<string>>(new Set());
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);

  const hydrated = useSyncExternalStore(
    subscribePromotionSessionStorage,
    () => true,
    () => false
  );

  const dismissedRaw = useSyncExternalStore(
    subscribePromotionSessionStorage,
    () =>
      typeof window === "undefined"
        ? "{}"
        : readSessionSnapshot(BANNER_DISMISSED_STORAGE_KEY),
    () => "{}"
  );

  const sessionViewsRaw = useSyncExternalStore(
    subscribePromotionSessionStorage,
    () =>
      typeof window === "undefined"
        ? "{}"
        : readSessionSnapshot(BANNER_IMPRESSION_COUNT_KEY),
    () => "{}"
  );

  const dismissedIds = useMemo(() => {
    try {
      const parsed = JSON.parse(dismissedRaw) as unknown;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, number>)
        : {};
    } catch {
      return {};
    }
  }, [dismissedRaw]);

  const sessionViews = useMemo(() => {
    try {
      const parsed = JSON.parse(sessionViewsRaw) as unknown;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, number>)
        : {};
    } catch {
      return {};
    }
  }, [sessionViewsRaw]);

  useEffect(() => {
    if (initialBanners) {
      return;
    }

    let active = true;
    getActiveBannersAction(placement).then((res) => {
      if (active && res.ok) {
        setFetchedBanners(res.banners);
      }
    }).catch(() => {
      if (active) setFetchedBanners([]);
    });
    return () => {
      active = false;
    };
  }, [initialBanners, placement]);

  const activeBanners = useMemo(() => {
    const banners = initialBanners ?? fetchedBanners;
    return sortBannersByPriority(banners).filter((banner) => {
      if (!isSafeBannerDestinationUrl(banner.destination_url)) return false;
      const { fallbackSrc } = resolveBannerImages(banner);
      if (!fallbackSrc || dismissedIds[banner.id]) return false;
      return (sessionViews[banner.id] ?? 0) < sessionViewCap;
    });
  }, [initialBanners, fetchedBanners, dismissedIds, sessionViews, sessionViewCap]);

  const activeBannerIdsKey = activeBanners.map((banner) => banner.id).join("|");
  const bannerScopeKey = `${placement}:${activeBannerIdsKey}`;
  const currentBannerIndex = bannerState.scopeKey === bannerScopeKey ? bannerState.index : 0;
  const normalizedBannerIndex = activeBanners.length ? currentBannerIndex % activeBanners.length : 0;

  useEffect(() => {
    if (activeBanners.length < 2) return;
    const interval = window.setInterval(() => {
      setBannerState((prev) => ({
        scopeKey: bannerScopeKey,
        index: ((prev.scopeKey === bannerScopeKey ? prev.index : 0) + 1) % activeBanners.length,
      }));
    }, 6000);
    return () => window.clearInterval(interval);
  }, [activeBanners.length, bannerScopeKey]);

  const activeBanner = activeBanners.length
    ? activeBanners[normalizedBannerIndex]
    : null;

  useEffect(() => {
    if (!hydrated || !activeBanner) return;

    const sessionKey = `${activeBanner.id}:${placement}`;
    if (trackedImpressionRef.current.has(sessionKey)) return;
    trackedImpressionRef.current.add(sessionKey);

    const currentViews = readPromotionSessionMap(BANNER_IMPRESSION_COUNT_KEY);
    writePromotionSessionMap(BANNER_IMPRESSION_COUNT_KEY, {
      ...currentViews,
      [activeBanner.id]: (currentViews[activeBanner.id] ?? 0) + 1,
    });

    const trackedImpressions = readPromotionSessionMap(BANNER_TRACKED_IMPRESSIONS_KEY);
    if (!trackedImpressions[sessionKey]) {
      writePromotionSessionMap(BANNER_TRACKED_IMPRESSIONS_KEY, {
        ...trackedImpressions,
        [sessionKey]: Date.now(),
      });
      trackBannerImpressionAction(activeBanner.id, placement).catch(() => {});
    }
  }, [activeBanner, hydrated, placement]);

  if (!activeBanner) {
    return null;
  }

  const { fallbackSrc, mobileSrc, desktopSrc } = resolveBannerImages(activeBanner);
  if (!fallbackSrc) {
    return null;
  }

  const destination = activeBanner.destination_url.trim();
  const isExternal = destination.startsWith("https://");
  const imageFailed = Boolean(failedImageIds[activeBanner.id]);

  function handleDismiss() {
    if (!activeBanner) return;
    const currentDismissed = readPromotionSessionMap(BANNER_DISMISSED_STORAGE_KEY);
    writePromotionSessionMap(BANNER_DISMISSED_STORAGE_KEY, {
      ...currentDismissed,
      [activeBanner.id]: Date.now(),
    });
  }

  function handleBannerClick() {
    if (!activeBanner) return;
    trackBannerClickAction(activeBanner.id, placement).catch(() => {});
  }

  const ctaContent = (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-neutral-950 shadow-sm transition group-hover:bg-violet-50">
      {activeBanner.cta_label?.trim() || "Learn more"}
      <ArrowRight className="h-3.5 w-3.5" />
    </span>
  );

  const innerContent = (
    <div className="relative overflow-hidden rounded-2xl border border-neutral-200 bg-gradient-to-br from-violet-900 via-neutral-950 to-indigo-950 shadow-sm">
      {imageFailed ? (
        <div className="flex h-44 w-full items-center justify-end pr-12 text-white/15 sm:h-52">
          <Sparkles className="h-24 w-24" />
        </div>
      ) : (
        <picture>
          {desktopSrc && (
            <source media="(min-width: 768px)" srcSet={desktopSrc} />
          )}
          {mobileSrc && (
            <source media="(max-width: 767px)" srcSet={mobileSrc} />
          )}
          <img
            src={fallbackSrc}
            alt={activeBanner.title}
            onError={() =>
              setFailedImageIds((prev) => ({ ...prev, [activeBanner.id]: true }))
            }
            className="h-44 w-full object-cover opacity-75 transition-transform duration-500 group-hover:scale-[1.02] sm:h-52"
          />
        </picture>
      )}

      <div className="absolute inset-0 bg-gradient-to-r from-neutral-950/90 via-neutral-950/60 to-transparent" />

      <div className="absolute inset-0 flex flex-col justify-end p-5 sm:justify-center sm:p-8">
        <div className="max-w-xl pr-8">
          <h3 className="font-serif text-lg font-bold tracking-tight text-white sm:text-2xl">
            {activeBanner.title}
          </h3>
          {activeBanner.description && (
            <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-neutral-200 sm:text-sm">
              {activeBanner.description}
            </p>
          )}
          <div className="mt-3 sm:mt-4">{ctaContent}</div>
        </div>
      </div>
    </div>
  );

  return (
    <section
      aria-label="Promotional banner"
      className={
        placement === "home"
          ? "mx-auto max-w-7xl px-5 pt-10 sm:px-6"
          : ""
      }
    >
      <div
        className="group relative touch-pan-y"
        onTouchStart={(event) => {
          const touch = event.touches[0];
          if (!touch) return;
          touchStartRef.current = { x: touch.clientX, y: touch.clientY };
          suppressClickRef.current = false;
        }}
        onTouchEnd={(event) => {
          const start = touchStartRef.current;
          touchStartRef.current = null;
          const touch = event.changedTouches[0];
          if (!start || !touch || activeBanners.length < 2) return;
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dx) < 45 || Math.abs(dx) <= Math.abs(dy) * 1.25) return;
          suppressClickRef.current = true;
          setBannerState((prev) => ({
            scopeKey: bannerScopeKey,
            index: ((prev.scopeKey === bannerScopeKey ? prev.index : 0) + (dx < 0 ? 1 : activeBanners.length - 1)) % activeBanners.length,
          }));
        }}
        onClickCapture={(event) => {
          if (!suppressClickRef.current) return;
          event.preventDefault();
          event.stopPropagation();
          suppressClickRef.current = false;
        }}
      >
        {isExternal ? (
          <a
            href={destination}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleBannerClick}
            className="block"
          >
            <div key={activeBanner.id} className="discover-banner-enter">{innerContent}</div>
          </a>
        ) : (
          <Link href={destination} onClick={handleBannerClick} className="block">
            <div key={activeBanner.id} className="discover-banner-enter">{innerContent}</div>
          </Link>
        )}

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss promotional banner"
          className="absolute right-3 top-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full bg-neutral-950/70 text-white backdrop-blur-sm transition hover:bg-neutral-950"
        >
          <X className="h-4 w-4" />
        </button>
        {activeBanners.length > 1 && (
          <div className="absolute bottom-2 right-3 z-10 flex items-center gap-1" role="group" aria-label="Choose promotional banner">
            {activeBanners.map((banner, index) => (
              <button
                key={banner.id}
                type="button"
                onClick={() => setBannerState({ scopeKey: bannerScopeKey, index })}
                aria-label={`Show promotion ${index + 1}`}
                aria-pressed={index === normalizedBannerIndex}
                className="flex h-6 w-6 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950/60"
              >
                <span className={`h-1.5 rounded-full transition-all ${index === normalizedBannerIndex ? "w-4 bg-white" : "w-1.5 bg-white/60 hover:bg-white"}`} />
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
