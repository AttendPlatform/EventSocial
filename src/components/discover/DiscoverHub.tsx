"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CalendarDays, Image as ImageIcon, Search } from "lucide-react";
import { getSocialAttendanceForEventsAction } from "@/app/actions/social";
import { useAuthStore } from "@/stores/useAuthStore";
import { createClient } from "@/lib/supabase/client";
import { getDiscoverData, type DiscoverResults } from "@/services/discover.service";
import {
  parseDiscoverFiltersFromSearchParams,
  serializeDiscoverFiltersToSearchParams,
  type DiscoverFilters,
} from "@/types/discover";
import type { SocialAttendanceMap } from "@/types/social";
import { DiscoverFilterBar } from "@/components/discover/DiscoverFilterBar";
import { DiscoverCardSkeletons } from "@/components/discover/DiscoverCardSkeletons";
import { EventCard } from "@/components/home/EventCard";
import { FeaturedEventsSection } from "@/components/home/FeaturedEventsSection";
import { PromotionalBannerSlot } from "@/components/home/PromotionalBannerSlot";
import { CampaignCard } from "@/components/campaigns/CampaignCard";
import type {
  FeaturedEventWithEvent,
  PromotionalBannerRecord,
} from "@/types/promotions";

const EMPTY_RESULTS: DiscoverResults = { events: [], campaigns: [], categories: [] };
const DEFAULT_FILTERS: DiscoverFilters = { dateFilter: "all", sortBy: "upcoming" };

function subscribePopState(callback: () => void) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

interface DiscoverHubProps {
  initialFeaturedEvents?: FeaturedEventWithEvent[];
  initialBanners?: PromotionalBannerRecord[];
}

export default function DiscoverHub({
  initialFeaturedEvents,
  initialBanners,
}: DiscoverHubProps = {}) {
  const urlSearch = useSyncExternalStore(
    subscribePopState,
    () => window.location.search,
    () => null
  );
  const [filtersOverride, setFiltersOverride] = useState<DiscoverFilters | null>(null);
  const filters = useMemo(
    () =>
      filtersOverride ??
      (urlSearch !== null
        ? parseDiscoverFiltersFromSearchParams(new URLSearchParams(urlSearch))
        : DEFAULT_FILTERS),
    [filtersOverride, urlSearch]
  );
  const filtersKey = useMemo(() => JSON.stringify(filters), [filters]);
  const [fetchState, setFetchState] = useState<{
    loadedKey: string | null;
    results: DiscoverResults;
    error: string;
  }>({ loadedKey: null, results: EMPTY_RESULTS, error: "" });
  const results = fetchState.results;
  const error = fetchState.error;
  const loading = urlSearch === null || fetchState.loadedKey !== filtersKey;

  const userId = useAuthStore((state) => state.user?.id ?? null);
  const [socialAttendance, setSocialAttendance] = useState<{
    ownerId: string | null;
    map: SocialAttendanceMap;
  }>({ ownerId: null, map: {} });
  const fetchedSocialRef = useRef<{ userId: string | null; ids: Set<string> }>({
    userId: null,
    ids: new Set(),
  });

  const resultEventIdsKey = useMemo(
    () => results.events.map((event) => event.id).join(","),
    [results.events]
  );

  useEffect(() => {
    if (!userId) {
      fetchedSocialRef.current = { userId: null, ids: new Set() };
      return;
    }

    if (fetchedSocialRef.current.userId !== userId) {
      fetchedSocialRef.current = { userId, ids: new Set() };
    }

    const unfetchedIds = results.events
      .map((event) => event.id)
      .filter((id) => !fetchedSocialRef.current.ids.has(id))
      .slice(0, 100);

    if (unfetchedIds.length === 0) {
      return;
    }

    for (const id of unfetchedIds) {
      fetchedSocialRef.current.ids.add(id);
    }

    let active = true;
    getSocialAttendanceForEventsAction(unfetchedIds).then((res) => {
      if (active && res.ok) {
        setSocialAttendance((prev) => ({
          ownerId: userId,
          map:
            prev.ownerId === userId
              ? { ...prev.map, ...res.attendance }
              : res.attendance,
        }));
      }
    });

    return () => {
      active = false;
    };
  }, [userId, resultEventIdsKey, results.events]);

  const visibleSocialAttendance =
    userId && socialAttendance.ownerId === userId
      ? socialAttendance.map
      : undefined;

  useEffect(() => {
    const handlePopState = () => setFiltersOverride(null);
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleFiltersChange = useCallback((nextFilters: DiscoverFilters) => {
    setFiltersOverride(nextFilters);
    const params = serializeDiscoverFiltersToSearchParams(nextFilters);
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    window.history.replaceState(window.history.state, "", nextUrl);
  }, []);

  useEffect(() => {
    if (urlSearch === null) return;
    let cancelled = false;
    getDiscoverData(createClient(), filters)
      .then((data) => {
        if (!cancelled) {
          setFetchState({ loadedKey: filtersKey, results: data, error: "" });
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setFetchState((prev) => ({
            ...prev,
            loadedKey: filtersKey,
            error: cause instanceof Error ? cause.message : "Unable to load Discover data.",
          }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [filters, filtersKey, urlSearch]);

  const hasFilters = Boolean(
    filters.search ||
    filters.city ||
    filters.isOnline ||
    filters.isFree ||
    filters.nearMe ||
    filters.categoryId ||
    (filters.dateFilter && filters.dateFilter !== "all")
  );
  const clearFilters = () => handleFiltersChange({ dateFilter: "all", sortBy: "upcoming" });

  return (
    <div className="min-h-screen bg-neutral-50/40 pb-24 md:pb-16">
      {/* DESKTOP DISCOVER TITLE BANNER */}
      <section className="hidden border-b border-neutral-100 bg-white md:block">
        <div className="mx-auto max-w-7xl px-6 py-8">
          <h1 className="font-serif text-3xl font-bold tracking-tight text-neutral-950 lg:text-4xl">
            Discover<span className="text-violet-600">.</span>
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Find upcoming events and join connected campaigns near you.
          </p>
        </div>
      </section>

      {/* MAIN CONTENT WRAPPER */}
      <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 sm:py-5">
        <DiscoverFilterBar
          filters={filters}
          onFiltersChange={handleFiltersChange}
          categories={results.categories}
          isPending={loading}
        />

        <PromotionalBannerSlot
          placement="discover"
          initialBanners={initialBanners}
        />

        <FeaturedEventsSection
          placement="discover"
          initialItems={initialFeaturedEvents}
        />

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* SECTION 1: EVENTS NEAR YOU (2-COLUMN GRID) */}
        <section className="mt-6 sm:mt-7" aria-busy={loading}>
          <div className="mb-2.5 sm:mb-3">
            <h2 className="font-serif text-xl font-bold tracking-tight text-neutral-950 sm:text-2xl">
              Events near you
            </h2>
          </div>

          {loading ? (
            <DiscoverCardSkeletons kind="event" />
          ) : results.events.length ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {results.events.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  friendsAttending={visibleSocialAttendance?.[event.id]}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-neutral-200 bg-white px-6 py-10 text-center">
              <CalendarDays className="mx-auto h-7 w-7 text-neutral-300" />
              <h3 className="mt-3 text-sm font-semibold text-neutral-900">No events found</h3>
              <p className="mt-1 text-xs text-neutral-500">Try a different search or loosen your filters.</p>
            </div>
          )}
        </section>

        {/* SECTION 2: JOIN CAMPAIGNS (HORIZONTAL CARDS) */}
        <section className="mt-7 sm:mt-9" aria-busy={loading}>
          <div className="mb-2.5 sm:mb-3">
            <h2 className="font-serif text-xl font-bold tracking-tight text-neutral-950 sm:text-2xl">
              Join Campaigns
            </h2>
          </div>

          {loading ? (
            <DiscoverCardSkeletons kind="campaign" />
          ) : results.campaigns.length ? (
            <div className="flex flex-col gap-3 sm:gap-4">
              {results.campaigns.map((campaign) => (
                <CampaignCard
                  key={campaign.id}
                  campaign={campaign}
                  layout="horizontal"
                  ctaVariant="participate"
                />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-neutral-200 bg-white px-6 py-10 text-center">
              <ImageIcon className="mx-auto h-7 w-7 text-neutral-300" />
              <h3 className="mt-3 text-sm font-semibold text-neutral-900">No campaigns found</h3>
              <p className="mt-1 text-xs text-neutral-500">Published campaigns connected to matching events will appear here.</p>
            </div>
          )}
        </section>

        {!loading && results.events.length === 0 && results.campaigns.length === 0 && hasFilters && (
          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-full bg-neutral-950 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-neutral-800"
            >
              <Search className="mr-2 inline h-4 w-4" />
              Clear all filters
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
