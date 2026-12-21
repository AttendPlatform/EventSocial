"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CalendarDays, Image as ImageIcon, Search, LoaderCircle } from "lucide-react";
import { getSocialAttendanceForEventsAction } from "@/app/actions/social";
import { useAuthStore } from "@/stores/useAuthStore";
import { createClient } from "@/lib/supabase/client";
import { getDiscoverData, type DiscoverResults } from "@/services/discover.service";
import { parseDiscoverFiltersFromSearchParams, serializeDiscoverFiltersToSearchParams, type DiscoverFilters } from "@/types/discover";
import type { SocialAttendanceMap } from "@/types/social";
import { DiscoverFilterBar } from "@/components/discover/DiscoverFilterBar";
import { DiscoverCardSkeletons } from "@/components/discover/DiscoverCardSkeletons";
import { DiscoverCarousel } from "@/components/discover/DiscoverCarousel";
import { EventCard } from "@/components/home/EventCard";
import { FeaturedEventsSection } from "@/components/home/FeaturedEventsSection";
import { PromotionalBannerSlot } from "@/components/home/PromotionalBannerSlot";
import { CampaignCard } from "@/components/campaigns/CampaignCard";
import type { FeaturedEventWithEvent, PromotionalBannerRecord } from "@/types/promotions";

const PAGE_EVENTS = 12;
const PAGE_CAMPAIGNS = 8;
const EMPTY_RESULTS: DiscoverResults = { events: [], campaigns: [], weekendEvents: [], popularEvents: [], nearbyEvents: [], recommendedEvents: [], pastAttendanceEvents: [], recentlyEndedEvents: [], recentlyAddedEvents: [], categories: [], eventsHasMore: false, campaignsHasMore: false };
const DEFAULT_FILTERS: DiscoverFilters = { dateFilter: "all", sortBy: "for_you" };
const DISCOVER_LOCATION_KEY = "eventsocial:discover-location:v1";
function readSavedDiscoverLocation(): { latitude: number; longitude: number } | null {
  try {
    const raw = window.localStorage.getItem(DISCOVER_LOCATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { latitude?: unknown; longitude?: unknown };
    if (typeof parsed.latitude !== "number" || typeof parsed.longitude !== "number" || !Number.isFinite(parsed.latitude) || !Number.isFinite(parsed.longitude) || Math.abs(parsed.latitude) > 90 || Math.abs(parsed.longitude) > 180) return null;
    return { latitude: parsed.latitude, longitude: parsed.longitude };
  } catch { return null; }
}

function subscribePopState(callback: () => void) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}
interface DiscoverHubProps {
  initialFeaturedEvents?: FeaturedEventWithEvent[];
  initialBanners?: PromotionalBannerRecord[];
}
export default function DiscoverHub({ initialFeaturedEvents, initialBanners }: DiscoverHubProps = {}) {
  const urlSearch = useSyncExternalStore(subscribePopState, () => window.location.search, () => null);
  const [filtersOverride, setFiltersOverride] = useState<DiscoverFilters | null>(null);
  const filters = useMemo(() => filtersOverride ?? (urlSearch !== null
    ? parseDiscoverFiltersFromSearchParams(new URLSearchParams(urlSearch)) : DEFAULT_FILTERS), [filtersOverride, urlSearch]);
  const filtersKey = useMemo(() => JSON.stringify(filters), [filters]);
  const [eventOffset, setEventOffset] = useState(0);
  const [campaignOffset, setCampaignOffset] = useState(0);
  const [fetchState, setFetchState] = useState<{ loadedKey: string | null; results: DiscoverResults; error: string }>({
    loadedKey: null, results: EMPTY_RESULTS, error: "",
  });
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"events" | "campaigns">("events");
  const tabScrollPositionsRef = useRef<Record<"events" | "campaigns", number>>({ events: 0, campaigns: 0 });
  const switchTab = useCallback((tab: "events" | "campaigns") => {
    if (tab === activeTab) return;
    tabScrollPositionsRef.current[activeTab] = window.scrollY;
    setActiveTab(tab);
  }, [activeTab]);
  const [showTabBar, setShowTabBar] = useState(true);
  const [isScrolled, setIsScrolled] = useState(false);
  const lastScrollYRef = useRef(0);

  // Keep an independent scroll position for each tab.
  useEffect(() => {
    const targetY = tabScrollPositionsRef.current[activeTab];
    const frame = window.requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: "instant" });
      lastScrollYRef.current = targetY;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeTab]);
  const [expandedFeed, setExpandedFeed] = useState<string | null>(null);
  const [campaignFeedExpanded, setCampaignFeedExpanded] = useState(false);
  const [loadingEventsMore, setLoadingEventsMore] = useState(false);
  const [loadingCampaignsMore, setLoadingCampaignsMore] = useState(false);
  const [retryVersion, setRetryVersion] = useState(0);
  const [savedCoordinates, setSavedCoordinates] = useState<{ latitude: number; longitude: number } | null>(null);
  const results = fetchState.results;
  const error = fetchState.error;
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const [socialAttendance, setSocialAttendance] = useState<{ ownerId: string | null; map: SocialAttendanceMap }>({ ownerId: null, map: {} });
  const fetchedSocialRef = useRef<{ userId: string | null; ids: Set<string> }>({ userId: null, ids: new Set() });

  useEffect(() => {
    let cancelled = false;
    const saved = readSavedDiscoverLocation();
    if (saved) setSavedCoordinates(saved);
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (cancelled) return;
      const next = { latitude: coords.latitude, longitude: coords.longitude };
      setSavedCoordinates(next);
      try {
        window.localStorage.setItem(DISCOVER_LOCATION_KEY, JSON.stringify({ ...next, savedAt: Date.now() }));
      } catch { /* session still uses coordinates */ }
    }, () => {
      // Location is optional. Browser permission settings remain in control of future attempts.
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 900000 });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    lastScrollYRef.current = window.scrollY;
    const handleScroll = () => {
      const currentY = window.scrollY;
      tabScrollPositionsRef.current[activeTab] = currentY;
      // Scroll-responsive tab navigation is a mobile-only convenience.
      if (window.matchMedia("(min-width: 768px)").matches) {
        setIsScrolled(false);
        setShowTabBar(true);
        lastScrollYRef.current = currentY;
        return;
      }
      const delta = currentY - lastScrollYRef.current;
      setIsScrolled(currentY > 80);
      if (currentY <= 80) setShowTabBar(true);
      else if (delta > 6) setShowTabBar(false);
      else if (delta < -6) setShowTabBar(true);
      lastScrollYRef.current = currentY;
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll);
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, [activeTab]);

  useEffect(() => {
    const handlePopState = () => { setFiltersOverride(null); setEventOffset(0); setCampaignOffset(0); setLoading(true); setLoadingEventsMore(false); setLoadingCampaignsMore(false); setFetchState({ loadedKey: null, results: EMPTY_RESULTS, error: "" }); };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleFiltersChange = useCallback((nextFilters: DiscoverFilters) => {
    setEventOffset(0);
    setCampaignOffset(0);
    setLoading(true);
    setLoadingEventsMore(false);
    setLoadingCampaignsMore(false);
    setFetchState({ loadedKey: null, results: EMPTY_RESULTS, error: "" });
    setFiltersOverride(nextFilters);
    const params = serializeDiscoverFiltersToSearchParams(nextFilters);
    const query = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
  }, []);

  useEffect(() => {
    if (urlSearch === null) return;
    let cancelled = false;
    getDiscoverData(createClient(), { ...filters, userCoordinates: filters.userCoordinates ?? savedCoordinates, viewerUserId: userId }, {
      eventOffset, campaignOffset, eventPageSize: PAGE_EVENTS, campaignPageSize: PAGE_CAMPAIGNS,
      includeRecommendations: eventOffset === 0 && campaignOffset === 0,
    }).then((data) => {
      if (cancelled) return;
      setFetchState((previous) => {
        const sameFilter = previous.loadedKey === filtersKey;
        const uniqueById = <T extends { id: string }>(oldItems: T[], newItems: T[]) => {
          const seen = new Set(oldItems.map((item) => item.id));
          return [...oldItems, ...newItems.filter((item) => !seen.has(item.id))];
        };
        return {
          loadedKey: filtersKey,
          error: "",
          results: {
            ...data,
            events: eventOffset === 0 || !sameFilter ? data.events : uniqueById(previous.results.events, data.events),
            campaigns: campaignOffset === 0 || !sameFilter ? data.campaigns : uniqueById(previous.results.campaigns, data.campaigns),
            weekendEvents: sameFilter && eventOffset + campaignOffset > 0 ? previous.results.weekendEvents : data.weekendEvents,
            popularEvents: sameFilter && eventOffset + campaignOffset > 0 ? previous.results.popularEvents : data.popularEvents,
            nearbyEvents: sameFilter && eventOffset + campaignOffset > 0 ? previous.results.nearbyEvents : data.nearbyEvents,
            recommendedEvents: sameFilter && eventOffset + campaignOffset > 0 ? previous.results.recommendedEvents : data.recommendedEvents,
            pastAttendanceEvents: sameFilter && eventOffset + campaignOffset > 0 ? previous.results.pastAttendanceEvents : data.pastAttendanceEvents,
            recentlyEndedEvents: sameFilter && eventOffset + campaignOffset > 0 ? previous.results.recentlyEndedEvents : data.recentlyEndedEvents,
            recentlyAddedEvents: sameFilter && eventOffset + campaignOffset > 0 ? previous.results.recentlyAddedEvents : data.recentlyAddedEvents,
            categories: data.categories,
            eventsHasMore: data.eventsHasMore,
            campaignsHasMore: data.campaignsHasMore,
          },
        };
      });
    }).catch((cause: unknown) => {
      if (!cancelled) {
        if (eventOffset > 0) setEventOffset(Math.max(0, eventOffset - PAGE_EVENTS));
        if (campaignOffset > 0) setCampaignOffset(Math.max(0, campaignOffset - PAGE_CAMPAIGNS));
        setFetchState((previous) => ({
          ...previous, loadedKey: filtersKey,
          error: "We couldn’t load the latest events and campaigns. Check your connection and try again.",
        }));
      }
    }).finally(() => {
      if (!cancelled) { setLoading(false); setLoadingEventsMore(false); setLoadingCampaignsMore(false); }
    });
    return () => { cancelled = true; };
  }, [filters, filtersKey, urlSearch, eventOffset, campaignOffset, userId, retryVersion, savedCoordinates]);

  const resultEventIdsKey = useMemo(() => results.events.map((event) => event.id).join(","), [results.events]);
  useEffect(() => {
    if (!userId) { fetchedSocialRef.current = { userId: null, ids: new Set() }; return; }
    if (fetchedSocialRef.current.userId !== userId) fetchedSocialRef.current = { userId, ids: new Set() };
    const ids = results.events.map((event) => event.id).filter((id) => !fetchedSocialRef.current.ids.has(id)).slice(0, 100);
    if (!ids.length) return;
    ids.forEach((id) => fetchedSocialRef.current.ids.add(id));
    let active = true;
    getSocialAttendanceForEventsAction(ids).then((response) => {
      if (active && response.ok) setSocialAttendance((previous) => ({
        ownerId: userId, map: previous.ownerId === userId ? { ...previous.map, ...response.attendance } : response.attendance,
      }));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [userId, resultEventIdsKey, results.events]);

  const visibleSocialAttendance = userId && socialAttendance.ownerId === userId ? socialAttendance.map : undefined;
  const hasFilters = Boolean(filters.search || filters.city || filters.isOnline || filters.isFree || filters.nearMe || filters.categoryId || (filters.dateFilter && filters.dateFilter !== "all"));
  const clearFilters = () => handleFiltersChange({ dateFilter: "all", sortBy: "for_you" });
  const retryDiscover = () => { setLoading(true); setFetchState((previous) => ({ ...previous, error: "" })); setRetryVersion((value) => value + 1); };
  const eventHeading = filters.nearMe ? "Events near you" : filters.city ? `Events in ${filters.city}` : filters.isOnline ? "Online events" : "Upcoming events";
  const showPromotions = !hasFilters;
  const attendedCategoryCounts = new Map<string, number>();
  results.pastAttendanceEvents.forEach((event) => { const category = event.category?.name; if (category) attendedCategoryCounts.set(category, (attendedCategoryCounts.get(category) ?? 0) + 1); });
  const strongestAttendedCategory = [...attendedCategoryCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const personalizedRecommendationTitle = strongestAttendedCategory ? `Because you attended ${strongestAttendedCategory} events` : null;
  const recommendationPool = [...results.recommendedEvents, ...results.nearbyEvents, ...results.weekendEvents, ...results.recentlyAddedEvents, ...results.popularEvents, ...results.events];
  const uniqueRecommendationPool = [...new Map(recommendationPool.map((event) => [event.id, event])).values()];
  const onlineEvents = uniqueRecommendationPool.filter((event) => event.is_online);
  const learningEvents = uniqueRecommendationPool.filter((event) => /learn|education|workshop|training|seminar|course|lecture|masterclass|career|professional development|skill|academic|science/i.test(event.category?.name ?? ""));
  const usedEventIds = new Set<string>();
  if (activeTab === "events" && !hasFilters) results.events.forEach((event) => usedEventIds.add(event.id));
  const renderEventStrip = (title: string, items: DiscoverResults["events"], showSeeMore = true) => {
    const unique = items.filter((event) => {
      if (usedEventIds.has(event.id)) return false;
      usedEventIds.add(event.id);
      return true;
    });
    if (!unique.length) return null;
    return <section key={title} className="discover-section mt-7 px-4 sm:px-0 lg:mt-10" aria-label={title}>
      <div className="mb-3 flex items-center justify-between gap-3 lg:mb-4">
        <h2 className="font-serif text-xl font-bold sm:text-2xl lg:text-[1.65rem]">{title}</h2>
        {showSeeMore && <button type="button" onClick={() => setExpandedFeed((current) => current === title ? null : title)} className="shrink-0 text-xs font-semibold text-violet-700 hover:text-violet-800 dark:text-violet-400 sm:rounded-full sm:px-3 sm:py-2 sm:transition sm:hover:bg-violet-50 dark:sm:hover:bg-violet-950/40">{expandedFeed === title ? "Show less" : "See all"}</button>}
      </div>
      {expandedFeed === title ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
          {unique.map((event) => <div key={event.id} className="min-w-0"><EventCard event={event} friendsAttending={visibleSocialAttendance?.[event.id]} /></div>)}
        </div>
      ) : (
        <DiscoverCarousel label={title} className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:grid lg:grid-flow-row lg:grid-cols-3 lg:overflow-visible xl:grid-cols-4">
          {unique.map((event) => <div key={event.id} className="w-[calc(50%-6px)] min-w-[calc(50%-6px)] shrink-0 snap-start"><EventCard event={event} friendsAttending={visibleSocialAttendance?.[event.id]} /></div>)}
        </DiscoverCarousel>
      )}
    </section>;
  };
  const renderCampaignStrip = (title: string, items: DiscoverResults["campaigns"]) => items.length ? <section key={title} className="discover-section mt-7 px-4 sm:px-0 lg:mt-10" aria-label={title}>
    <div className="mb-3 flex items-center justify-between gap-3 lg:mb-4"><h2 className="font-serif text-xl font-bold sm:text-2xl lg:text-[1.65rem]">{title}</h2>{activeTab === "events" && <button type="button" onClick={() => { setCampaignFeedExpanded(true); switchTab("campaigns"); }} className="shrink-0 text-xs font-semibold text-violet-700 hover:text-violet-800 dark:text-violet-400 sm:rounded-full sm:px-3 sm:py-2 sm:transition sm:hover:bg-violet-50 dark:sm:hover:bg-violet-950/40">See all campaigns</button>}</div>
    {activeTab === "events" ? (
      <DiscoverCarousel label={title} className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {Array.from({ length: Math.ceil(items.length / 2) }, (_, pageIndex) => (
          <div key={pageIndex} className="w-[calc(100%-1.25rem)] min-w-[calc(100%-1.25rem)] shrink-0 snap-start sm:w-[calc(100%-2rem)] sm:min-w-[calc(100%-2rem)]">
            <div className="flex flex-col gap-3 sm:gap-4">
              {items.slice(pageIndex * 2, pageIndex * 2 + 2).map((campaign) => (
                <CampaignCard
                  key={campaign.id}
                  campaign={campaign}
                  layout="horizontal"
                  ctaVariant="participate"
                />
              ))}
            </div>
          </div>
        ))}
      </DiscoverCarousel>
    ) : (
      <div className="flex flex-col gap-3 sm:gap-4">
        {items.map((campaign) => (
          <CampaignCard
            key={campaign.id}
            campaign={campaign}
            layout="horizontal"
            ctaVariant="participate"
          />
        ))}
      </div>
    )}
  </section> : null;

  return (
    <div data-discover-page className="min-h-screen bg-[#faf9f7] pb-24 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100 md:pb-16">
      <div className="mx-auto max-w-7xl px-0 py-3 sm:px-5 sm:py-5 lg:px-8">
        <nav aria-label="Discover sections" className={`${isScrolled ? "fixed inset-x-0 top-0 z-50 w-full shadow-md sm:left-1/2 sm:right-auto sm:w-fit sm:-translate-x-1/2" : "relative"} mb-4 flex border-b border-neutral-200 bg-[#faf9f7]/95 px-4 backdrop-blur-sm transition-transform duration-200 dark:border-neutral-800 dark:bg-neutral-950/95 sm:mb-6 sm:rounded-full sm:border sm:bg-white sm:p-1 sm:shadow-sm dark:sm:border-neutral-800 dark:sm:bg-neutral-900 ${showTabBar ? "translate-y-0" : "-translate-y-full"}`}>
          <button type="button" onClick={() => switchTab("events")} className={activeTab === "events" ? "min-h-11 flex-1 transition-colors duration-200 active:scale-[0.97] border-b-[3px] border-violet-600 text-sm font-semibold text-violet-700 sm:min-h-10 sm:flex-none sm:min-w-32 sm:rounded-full sm:border-0 sm:bg-violet-600 sm:px-5 sm:text-white sm:shadow-sm" : "min-h-11 flex-1 transition-colors duration-200 active:scale-[0.97] border-b-[3px] border-transparent text-sm font-semibold text-neutral-500 sm:min-h-10 sm:flex-none sm:min-w-32 sm:rounded-full sm:px-5 sm:transition sm:hover:bg-neutral-100 sm:hover:text-neutral-900 dark:sm:text-neutral-400 dark:sm:hover:bg-neutral-800"}>Events</button>
          <button type="button" onClick={() => switchTab("campaigns")} className={activeTab === "campaigns" ? "min-h-11 flex-1 transition-colors duration-200 active:scale-[0.97] border-b-[3px] border-violet-600 text-sm font-semibold text-violet-700 sm:min-h-10 sm:flex-none sm:min-w-32 sm:rounded-full sm:border-0 sm:bg-violet-600 sm:px-5 sm:text-white sm:shadow-sm" : "min-h-11 flex-1 transition-colors duration-200 active:scale-[0.97] border-b-[3px] border-transparent text-sm font-semibold text-neutral-500 sm:min-h-10 sm:flex-none sm:min-w-32 sm:rounded-full sm:px-5 sm:transition sm:hover:bg-neutral-100 sm:hover:text-neutral-900 dark:sm:text-neutral-400 dark:sm:hover:bg-neutral-800"}>Campaigns</button>
        </nav>
        <div className="px-4 sm:px-0">
          <DiscoverFilterBar key={filters.search ?? "empty-search"} filters={filters} onFiltersChange={handleFiltersChange} categories={results.categories} isPending={loading} searchPlaceholder={activeTab === "campaigns" ? "Search campaigns, events, hosts" : "Search events, hosts, places"} />
        </div>
        {hasFilters && (
          <div className="mx-4 mt-3 flex flex-wrap items-center gap-2 sm:mx-0" aria-label="Active filters">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Showing</span>
            {filters.search && <span className="rounded-full bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800 dark:bg-violet-950/40 dark:text-violet-200">“{filters.search}”</span>}
            {filters.city && <span className="rounded-full bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800 dark:bg-violet-950/40 dark:text-violet-200">{filters.city}</span>}
            {filters.nearMe && <span className="rounded-full bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800 dark:bg-violet-950/40 dark:text-violet-200">Near your location</span>}
            {filters.isOnline && <span className="rounded-full bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800 dark:bg-violet-950/40 dark:text-violet-200">Online events</span>}
            {filters.isFree && <span className="rounded-full bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800 dark:bg-violet-950/40 dark:text-violet-200">Free to attend</span>}
            {filters.categoryId && <span className="rounded-full bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800 dark:bg-violet-950/40 dark:text-violet-200">{results.categories.find((category) => category.id === filters.categoryId)?.name ?? "Selected category"}</span>}
            {filters.dateFilter && filters.dateFilter !== "all" && <span className="rounded-full bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800 dark:bg-violet-950/40 dark:text-violet-200">{({today:"Today",this_weekend:"This weekend",this_week:"This week",this_month:"This month"} as Record<string,string>)[filters.dateFilter] ?? "Selected dates"}</span>}
            <button type="button" onClick={clearFilters} className="ml-auto rounded-full px-2 py-1.5 text-xs font-semibold text-neutral-500 underline decoration-neutral-300 underline-offset-4 transition hover:text-violet-700">Clear filters</button>
          </div>
        )}

        {showPromotions && (
          <div className="mx-4 mt-5 sm:mx-0"><PromotionalBannerSlot placement="discover" initialBanners={initialBanners} /></div>
        )}
        {showPromotions && activeTab === "events" && (
          <div className="mt-5"><FeaturedEventsSection placement="discover" initialItems={initialFeaturedEvents} /></div>
        )}

        {error && <div role="alert" className="mx-4 mt-4 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-200 sm:mx-0 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold">Discover is having trouble loading</p><p className="mt-1 text-xs leading-5 text-amber-800 dark:text-amber-300">{error}</p></div><button type="button" onClick={retryDiscover} disabled={loading} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-amber-300 bg-white px-4 text-xs font-semibold text-amber-900 transition hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-sm active:scale-95 disabled:opacity-60 dark:border-amber-800 dark:bg-neutral-900 dark:text-amber-200">{loading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}Try again</button></div>}

        {activeTab === "events" && (hasFilters ? (
          <section className="mt-6 px-4 sm:mt-8 sm:px-0" aria-busy={loading}>
            <div className="mb-3"><h2 className="font-serif text-xl font-bold sm:text-2xl">{eventHeading}</h2></div>
            {loading && results.events.length === 0 ? <DiscoverCardSkeletons kind="event" count={3} layout="carousel" /> :
              results.events.length ? <>
                <DiscoverCarousel label={eventHeading} className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {results.events.map((event, index) => <div key={event.id} className="w-[min(84vw,600px)] shrink-0 snap-start sm:w-[min(66vw,620px)]"><EventCard event={event} friendsAttending={visibleSocialAttendance?.[event.id]} priority={index < 2} animationDelayMs={index < 4 ? index * 55 : 0} /></div>)}
                </DiscoverCarousel>
                {results.eventsHasMore && <div className="mt-5 flex justify-center"><button type="button" disabled={loading} onClick={() => { setLoadingEventsMore(true); setEventOffset((value) => value + PAGE_EVENTS); }} className="inline-flex h-10 items-center gap-2 rounded-full border border-neutral-200 transition duration-200 hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-md active:scale-95 disabled:opacity-60 bg-white px-5 text-sm font-semibold text-neutral-800 shadow-sm dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100">{loadingEventsMore && <LoaderCircle className="h-4 w-4 animate-spin" />}Load more events</button></div>}
              </> : !loading ? <div className="rounded-2xl border border-dashed border-neutral-200 bg-white px-6 py-9 text-center dark:border-neutral-800 dark:bg-neutral-900"><CalendarDays className="mx-auto h-7 w-7 text-neutral-300" /><h3 className="mt-3 text-sm font-semibold">No events match these filters</h3><p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-neutral-500">Try a different date or location, or remove a filter to discover more events.</p><button type="button" onClick={clearFilters} className="mt-4 rounded-full bg-violet-600 px-4 py-2 text-xs font-semibold text-white transition hover:-translate-y-0.5 hover:bg-violet-700 hover:shadow-md active:scale-95">Clear filters</button></div> : null}
            {!loading && results.campaigns.length > 0 && renderCampaignStrip("Campaigns related to your search", results.campaigns.slice(0, 4))}
          </section>
        ) : (
          <>
            {loading && results.events.length === 0 ? <div className="mt-6 px-4 sm:px-0"><DiscoverCardSkeletons kind="event" count={2} /></div> : null}
            {results.events.length > 0 && <section className="mt-7 px-4 sm:px-0" aria-label="Explore events" aria-busy={loading}>
              <div className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-5 lg:space-y-0 xl:grid-cols-3 2xl:gap-6">
                {results.events.slice(0, 4).map((event, index) => <EventCard key={event.id} event={event} friendsAttending={visibleSocialAttendance?.[event.id]} priority={index < 2} animationDelayMs={index * 55} />)}
              </div>
              {results.eventsHasMore && <div className="mt-5 flex justify-center"><button type="button" disabled={loading} onClick={() => { setLoadingEventsMore(true); setEventOffset((value) => value + PAGE_EVENTS); }} className="inline-flex h-10 items-center gap-2 rounded-full border border-neutral-200 transition duration-200 hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-md active:scale-95 disabled:opacity-60 bg-white px-5 text-sm font-semibold text-neutral-800 shadow-sm dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100">{loadingEventsMore && <LoaderCircle className="h-4 w-4 animate-spin" />}Load more events</button></div>}
            </section>}
            {loading && results.campaigns.length === 0 ? (
              <section className="mt-7 px-4 sm:px-0 lg:mt-10" aria-label="Campaigns you can join" aria-busy="true">
                <div className="mb-3 flex items-center justify-between gap-3 lg:mb-4">
                  <h2 className="font-serif text-xl font-bold sm:text-2xl lg:text-[1.65rem]">Campaigns you can join</h2>
                </div>
                <DiscoverCardSkeletons kind="campaign" count={2} layout="stacked-carousel" />
              </section>
            ) : null}
            {renderCampaignStrip("Campaigns you can join", results.campaigns.slice(0, 4))}
            {results.events.length > 4 && <section className="mt-7 px-4 sm:px-0" aria-label="More events"><div className="space-y-4">{results.events.slice(4, 8).map((event) => <EventCard key={event.id} event={event} friendsAttending={visibleSocialAttendance?.[event.id]} />)}</div></section>}
            {personalizedRecommendationTitle && renderEventStrip(personalizedRecommendationTitle, results.recommendedEvents)}
            {renderEventStrip("Happening this weekend", results.weekendEvents)}
            {filters.userCoordinates && renderEventStrip("Events near you", results.nearbyEvents)}
            {renderEventStrip("Recently added", results.recentlyAddedEvents)}
            {renderEventStrip("Online events: join from anywhere", onlineEvents)}
            {renderEventStrip("Learn, grow & explore", learningEvents)}
            {renderEventStrip("Recently ended", results.recentlyEndedEvents)}
            {renderEventStrip("Popular events", results.popularEvents)}
            {results.events.length > 8 && <section className="mt-7 px-4 sm:px-0" aria-label="More upcoming events"><div className="space-y-4">{results.events.slice(8).map((event) => <EventCard key={event.id} event={event} friendsAttending={visibleSocialAttendance?.[event.id]} />)}</div></section>}
            {!loading && !results.events.length && !results.weekendEvents.length && !results.popularEvents.length && !results.nearbyEvents.length && !results.recommendedEvents.length && !results.pastAttendanceEvents.length && !results.recentlyAddedEvents.length && !results.recentlyEndedEvents.length && <div className="mt-6 rounded-2xl border border-dashed border-neutral-200 bg-white px-6 py-10 text-center dark:border-neutral-800 dark:bg-neutral-900"><CalendarDays className="mx-auto h-7 w-7 text-neutral-300" /><h3 className="mt-3 text-sm font-semibold">Discover events around you</h3><p className="mt-1 text-xs text-neutral-500">New events and experiences will appear here as organisers publish them.</p></div>}
          </>
        ))}

        {activeTab === "campaigns" && (
          <>
            {loading && results.campaigns.length === 0 ? <div className="mt-6 px-4 sm:px-0"><DiscoverCardSkeletons kind="campaign" count={2} /></div> : null}
            {campaignFeedExpanded ? renderCampaignStrip("All campaigns", results.campaigns) : <>
              {renderCampaignStrip("Recommended campaigns", results.campaigns.slice(0, 4))}
              {renderCampaignStrip("More campaigns to explore", results.campaigns.slice(4))}
            </>}
            {renderEventStrip("Events you might like", results.recommendedEvents.length ? results.recommendedEvents : results.popularEvents)}
            {results.campaignsHasMore && <div className="mt-5 flex justify-center"><button type="button" disabled={loading} onClick={() => { setLoadingCampaignsMore(true); setCampaignOffset((value) => value + PAGE_CAMPAIGNS); }} className="inline-flex h-10 items-center gap-2 rounded-full border border-neutral-200 transition duration-200 hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-md active:scale-95 disabled:opacity-60 bg-white px-5 text-sm font-semibold text-neutral-800 shadow-sm dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100">{loadingCampaignsMore && <LoaderCircle className="h-4 w-4 animate-spin" />}Load more campaigns</button></div>}
            {!loading && results.campaigns.length === 0 && <div className="mt-6 rounded-2xl border border-dashed border-neutral-200 bg-white px-6 py-10 text-center dark:border-neutral-800 dark:bg-neutral-900"><ImageIcon className="mx-auto h-7 w-7 text-neutral-300" /><h3 className="mt-3 text-sm font-semibold">No campaigns to show</h3><p className="mt-1 text-xs text-neutral-500">Published campaigns connected to events will appear here.</p></div>}
          </>
        )}

        {!loading && results.events.length === 0 && results.campaigns.length === 0 && hasFilters && <div className="mt-7 px-4 text-center sm:px-0"><button type="button" onClick={clearFilters} className="rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-neutral-700 dark:bg-white dark:text-neutral-900"> <Search className="mr-2 inline h-4 w-4" />Clear all filters</button></div>}
      </div>
    </div>
  );
}
