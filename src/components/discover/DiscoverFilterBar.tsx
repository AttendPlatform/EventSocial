"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, LoaderCircle, MapPin, Search, Tag, X, Crosshair } from "lucide-react";
import {
  DATE_FILTER_OPTIONS, NIGERIAN_DISCOVER_CITIES, NIGERIAN_STATES,
  type DateFilterOption, type DiscoverCategoryItem, type DiscoverFilters,
} from "@/types/discover";

interface DiscoverFilterBarProps {
  filters: DiscoverFilters;
  onFiltersChange: (filters: DiscoverFilters) => void;
  categories: DiscoverCategoryItem[];
  isPending?: boolean;
  searchPlaceholder?: string;
}
export function DiscoverFilterBar({ filters, onFiltersChange, categories, isPending = false, searchPlaceholder = "Search events, hosts, places" }: DiscoverFilterBarProps) {
  const [search, setSearch] = useState(filters.search ?? "");
  const [locationError, setLocationError] = useState("");
  const [locationOpen, setLocationOpen] = useState(false);
  const [locationSearch, setLocationSearch] = useState("");
  const [locating, setLocating] = useState(false);
  const categoryRailRef = useRef<HTMLDivElement | null>(null);
  const categoryTouchStartX = useRef<number | null>(null);
  const edgeResetRef = useRef<number | null>(null);
  const [categoryEdge, setCategoryEdge] = useState<"start" | "end" | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const filtersRef = useRef(filters);
  useEffect(() => { filtersRef.current = filters; }, [filters]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const value = search.trim() || undefined;
      if (value !== filtersRef.current.search) onFiltersChange({ ...filtersRef.current, search: value });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [search, onFiltersChange]);

  const locationLabel = filters.nearMe ? "Near me" : filters.isOnline ? "Online" : filters.city || "All locations";
  const dateLabel = !filters.dateFilter || filters.dateFilter === "all" ? "Any date" : DATE_FILTER_OPTIONS.find((option) => option.value === filters.dateFilter)?.label ?? "Any date";

  function changeLocation(value: string) {
    setLocationError("");
    if (value !== "near_me") setLocationOpen(false);
    if (value === "near_me") {
      if (!navigator.geolocation) { setLocationError("Location is not available in this browser."); return; }
      setLocating(true);
      navigator.geolocation.getCurrentPosition(({ coords }) => {
        onFiltersChange({ ...filters, city: undefined, isOnline: undefined, nearMe: true, sortBy: "nearest", userCoordinates: { latitude: coords.latitude, longitude: coords.longitude } });
        setLocating(false);
        setLocationOpen(false);
      }, () => {
        setLocationError("Location permission was denied. Choose a city or all locations instead.");
        setLocating(false);
      }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
      return;
    }
    onFiltersChange({
      ...filters,
      city: value === "all" || value === "online" ? undefined : value,
      isOnline: value === "online" ? true : undefined,
      nearMe: false, userCoordinates: undefined,
      sortBy: value === "all" ? "upcoming" : filters.sortBy,
    });
  }

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    inputRef.current?.blur();
    onFiltersChange({ ...filtersRef.current, search: search.trim() || undefined });
  }
  function showCategoryEdge(edge: "start" | "end") {
    setCategoryEdge(edge);
    if (edgeResetRef.current !== null) window.clearTimeout(edgeResetRef.current);
    edgeResetRef.current = window.setTimeout(() => setCategoryEdge(null), 260);
  }

  useEffect(() => () => {
    if (edgeResetRef.current !== null) window.clearTimeout(edgeResetRef.current);
  }, []);

  function handleCategoryTouchMove(event: React.TouchEvent<HTMLDivElement>) {
    const startX = categoryTouchStartX.current;
    if (startX === null) return;
    const delta = event.touches[0].clientX - startX;
    const rail = categoryRailRef.current;
    if (!rail || Math.abs(delta) < 12) return;
    const atStart = rail.scrollLeft <= 1;
    const atEnd = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 2;
    if (delta > 0 && atStart) showCategoryEdge("start");
    if (delta < 0 && atEnd) showCategoryEdge("end");
  }

  function toggleCategory(categoryId?: string) {
    onFiltersChange({ ...filters, categoryId: filters.categoryId === categoryId ? undefined : categoryId });
  }

  return (
    <section className="space-y-3 lg:rounded-3xl lg:border lg:border-neutral-200/80 lg:bg-white/70 lg:p-5 lg:shadow-sm lg:backdrop-blur-sm dark:lg:border-neutral-800 dark:lg:bg-neutral-900/60" aria-busy={isPending}>
      <form onSubmit={submitSearch} className="relative">
        <label className="relative block">
          <span className="sr-only">Search events, campaigns, hosts and places</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input ref={inputRef} type="search" enterKeyHint="search" value={search} onChange={(event) => setSearch(event.target.value)}
            placeholder={searchPlaceholder} className="h-12 w-full rounded-full border border-neutral-200 bg-white pl-11 pr-11 text-sm shadow-sm outline-none transition placeholder:text-neutral-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:focus:ring-violet-950" />
          {search ? <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className="absolute right-4 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700"><X className="h-4 w-4" /></button> :
            isPending ? <LoaderCircle className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-violet-600" /> : null}
        </label>
      </form>

      <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:flex-wrap lg:overflow-visible">
        <button type="button" onClick={() => setLocationOpen(true)} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-violet-200 bg-violet-50 px-3 text-xs font-semibold text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
          {locating ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
          <span>{locationLabel}</span><ChevronDown className="h-3 w-3" />
        </button>
        <label className="relative inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200">
          <CalendarDays className="h-3.5 w-3.5 text-neutral-500" /><span>{dateLabel}</span><ChevronDown className="h-3 w-3 text-neutral-400" />
          <select aria-label="Choose event date" value={filters.dateFilter ?? "all"} onChange={(event) => onFiltersChange({ ...filters, dateFilter: event.target.value as DateFilterOption })} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
            <option value="all">Any date</option><option value="today">Today</option><option value="this_weekend">This Weekend</option><option value="this_week">This Week</option><option value="this_month">This Month</option>
          </select>
        </label>
        <button type="button" role="switch" aria-checked={Boolean(filters.isFree)} onClick={() => onFiltersChange({ ...filters, isFree: !filters.isFree })}
          className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition ${filters.isFree ? "border-violet-600 bg-violet-600 text-white" : "border-neutral-200 bg-white text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"}`}>
          <span className={`relative h-4 w-7 rounded-full transition ${filters.isFree ? "bg-white/35" : "bg-neutral-200 dark:bg-neutral-700"}`}><span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition ${filters.isFree ? "left-3.5" : "left-0.5"}`} /></span>Free
        </button>
        <label className="relative inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200">
          <span>Sort</span>
          <select aria-label="Sort events" value={filters.sortBy ?? "for_you"} onChange={(event) => onFiltersChange({ ...filters, sortBy: event.target.value as "for_you" | "upcoming" | "popular" | "nearest" })} className="cursor-pointer bg-transparent outline-none">
            <option value="for_you">For you</option>
            <option value="upcoming">Soonest</option>
            <option value="popular">Popular</option>
            <option value="nearest" disabled={!filters.userCoordinates}>Nearest</option>
          </select>
        </label>
      </div>
      {locationOpen && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-neutral-950/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setLocationOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="discover-location-title" className="max-h-[88vh] w-full max-w-lg overflow-hidden rounded-t-3xl bg-white shadow-2xl dark:bg-neutral-900 sm:rounded-3xl">
            <div className="flex items-start justify-between border-b border-neutral-100 px-5 py-4 dark:border-neutral-800">
              <div><h2 id="discover-location-title" className="text-lg font-bold text-neutral-900 dark:text-neutral-100">Choose location</h2><p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Find events in your preferred location.</p></div>
              <button type="button" onClick={() => setLocationOpen(false)} aria-label="Close location selector" className="rounded-full p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"><X className="h-5 w-5" /></button>
            </div>
            <div className="max-h-[calc(88vh-76px)] space-y-4 overflow-y-auto p-5">
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => changeLocation("all")} aria-pressed={!filters.city && !filters.nearMe && !filters.isOnline} className={`flex min-h-[104px] items-center gap-3 rounded-2xl border p-3 text-left transition ${!filters.city && !filters.nearMe && !filters.isOnline ? "border-violet-300 bg-violet-50 dark:border-violet-800 dark:bg-violet-950/40" : "border-neutral-200 bg-white hover:border-violet-200 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:border-violet-900"}`}>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900 dark:text-violet-200"><MapPin className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-neutral-900 dark:text-neutral-100">All locations</span><span className="mt-0.5 block text-xs text-neutral-500 dark:text-neutral-400">Explore everywhere</span></span>
                  {!filters.city && !filters.nearMe && !filters.isOnline && <span className="h-3 w-3 shrink-0 rounded-full bg-violet-600 ring-4 ring-violet-100 dark:ring-violet-900" /> }
                </button>
                <button type="button" onClick={() => changeLocation("online")} aria-pressed={Boolean(filters.isOnline)} className={`flex min-h-[104px] items-center gap-3 rounded-2xl border p-3 text-left transition ${filters.isOnline ? "border-violet-300 bg-violet-50 dark:border-violet-800 dark:bg-violet-950/40" : "border-neutral-200 bg-white hover:border-violet-200 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:border-violet-900"}`}>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900 dark:text-violet-200"><Crosshair className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-neutral-900 dark:text-neutral-100">Online events</span><span className="mt-0.5 block text-xs text-neutral-500 dark:text-neutral-400">Join from anywhere</span></span>
                  {filters.isOnline && <span className="h-3 w-3 shrink-0 rounded-full bg-violet-600 ring-4 ring-violet-100 dark:ring-violet-900" /> }
                </button>
              </div>
              <button type="button" onClick={() => changeLocation("near_me")} aria-pressed={Boolean(filters.nearMe)} className={`flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition ${filters.nearMe ? "border-violet-300 bg-violet-50 dark:border-violet-800 dark:bg-violet-950/40" : "border-neutral-200 bg-white hover:border-violet-200 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:border-violet-900"}`}>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900 dark:text-violet-200"><Crosshair className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-neutral-900 dark:text-neutral-100">Near me</span><span className="mt-0.5 block text-xs text-neutral-500 dark:text-neutral-400">Use your current location</span></span>
                {filters.nearMe && <span className="h-3 w-3 rounded-full bg-violet-600 ring-4 ring-violet-100 dark:ring-violet-900" /> }
              </button>
              {locationError && <p role="status" className="text-xs text-amber-700 dark:text-amber-300">{locationError}</p>}
              <label className="flex h-11 items-center gap-2 rounded-xl border border-neutral-200 px-3 dark:border-neutral-700"><Search className="h-4 w-4 text-neutral-400" /><input value={locationSearch} onChange={(event) => setLocationSearch(event.target.value)} placeholder="City, venue or place" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-neutral-400" /><button type="button" onClick={() => setLocationSearch("")} aria-label="Clear location search" className="text-neutral-400"><X className="h-4 w-4" /></button></label>
              <div><h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-neutral-500">Popular locations</h3><div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {["Lagos", "Abuja", "Abakaliki", "Port Harcourt", "Owerri", "Enugu"].filter((city) => city.toLowerCase().includes(locationSearch.trim().toLowerCase())).map((city) => <button key={city} type="button" onClick={() => changeLocation(city)} className="flex min-h-12 w-full items-center gap-3 text-left text-sm font-medium text-neutral-800 hover:text-violet-700 dark:text-neutral-200"><MapPin className="h-4 w-4 text-violet-600" />{city}</button>)}
              </div></div>
              <div><h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-neutral-500">All locations</h3><div className="grid grid-cols-2 gap-2">
                {[...NIGERIAN_DISCOVER_CITIES.filter((city) => !["Lagos", "Abuja", "Port Harcourt", "Owerri", "Enugu"].includes(city)), ...NIGERIAN_STATES].filter((value) => value.toLowerCase().includes(locationSearch.trim().toLowerCase())).map((value) => <button key={value} type="button" onClick={() => changeLocation(value)} className="rounded-xl border border-neutral-200 px-3 py-3 text-left text-sm font-medium hover:border-violet-300 dark:border-neutral-700">{value}</button>)}
              </div></div>
            </div>
          </section>
        </div>
      )}
      {locationError && <p role="status" className="text-xs text-amber-700 dark:text-amber-300">{locationError}</p>}

      <div className="discover-filter-rail-wrap relative -mx-4 sm:mx-0" data-edge={categoryEdge ?? undefined}>
      <div ref={categoryRailRef} onTouchStart={(event) => { categoryTouchStartX.current = event.touches[0].clientX; }} onTouchMove={handleCategoryTouchMove} onTouchEnd={() => { categoryTouchStartX.current = null; }} onTouchCancel={() => { categoryTouchStartX.current = null; }} className="discover-filter-rail flex items-center gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-0" aria-label="Filter events by category" role="group">
        <button type="button" aria-pressed={!filters.categoryId} onClick={() => toggleCategory(undefined)}
          className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition ${!filters.categoryId ? "border-violet-600 bg-violet-600 text-white" : "border-neutral-200 bg-white text-neutral-700 hover:border-violet-300 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"}`}>
          <Tag className="h-3.5 w-3.5" />All categories
        </button>
        {categories.map((category) => {
          const active = filters.categoryId === category.id;
          return <button key={category.id} type="button" aria-pressed={active} onClick={() => toggleCategory(category.id)}
            className={`inline-flex h-9 shrink-0 items-center rounded-full border px-4 text-xs font-semibold transition ${active ? "border-violet-600 bg-violet-600 text-white" : "border-neutral-200 bg-white text-neutral-700 hover:border-violet-300 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"}`}>
            {category.name}
          </button>;
        })}
      </div>
    </div>
    </section>
  );
}
