import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { calculateDistance } from "@/lib/location/distance";
import { calculateBoundingBox, isWithinBoundingBox, matchesCity, type BoundingBox } from "@/lib/location";
import type { DiscoverFilters } from "@/types/discover";
import { resolveDateFilterRange } from "@/types/discover";
import type { CampaignCardData, CampaignParentEventSummary, CampaignTemplatePreview } from "@/types/campaigns";

type EventRow = Database["public"]["Tables"]["events"]["Row"];
type CategoryRow = Database["public"]["Tables"]["event_categories"]["Row"];
export type DiscoverEvent = Pick<EventRow, "id" | "creator_id" | "category_id" | "title" | "slug" | "description" | "cover_image" | "cover_card_image" | "cover_blur" | "cover_width" | "cover_height" | "venue_name" | "address" | "city" | "state" | "country" | "is_online" | "online_url" | "start_at" | "end_at" | "status" | "views" | "participant_count" | "created_at" | "latitude" | "longitude" | "participation_model" | "participation_config"> & {
  category: Pick<CategoryRow, "id" | "name" | "slug" | "icon"> | null;
  organizerName: string | null;
  distanceKm?: number;
  viewerStatus?: string | null;
  isSaved?: boolean;
  isEnded?: boolean;
};
export interface DiscoverCampaign extends CampaignCardData {
  event: (CampaignParentEventSummary & { category?: Pick<CategoryRow, "id" | "name" | "slug" | "icon"> | null; latitude?: number | null; longitude?: number | null; description?: string | null }) | null;
  template: CampaignTemplatePreview | null;
}
export interface DiscoverResults {
  events: DiscoverEvent[];
  campaigns: DiscoverCampaign[];
  weekendEvents: DiscoverEvent[];
  popularEvents: DiscoverEvent[];
  nearbyEvents: DiscoverEvent[];
  recommendedEvents: DiscoverEvent[];
  pastAttendanceEvents: DiscoverEvent[];
  recentlyEndedEvents: DiscoverEvent[];
  recentlyAddedEvents: DiscoverEvent[];
  categories: Pick<CategoryRow, "id" | "name" | "slug" | "icon">[];
  eventsHasMore: boolean;
  campaignsHasMore: boolean;
}
export interface DiscoverPageOptions { eventOffset?: number; campaignOffset?: number; eventPageSize?: number; campaignPageSize?: number; includeRecommendations?: boolean; }

const EVENT_COLUMNS = `
  id, creator_id, category_id, title, slug, description, cover_image, cover_card_image, cover_blur, cover_width, cover_height,
  venue_name, address, city, state, country, is_online, online_url,
  start_at, end_at, status, views, participant_count, created_at, latitude, longitude,
  participation_model, participation_config
`;
const includesQuery = (value: string | null | undefined, query: string) => Boolean(value?.toLocaleLowerCase().includes(query));
function normalizedLocationTerms(location: string): string[] {
  const normalized = location.trim().toLowerCase();
  if (normalized === "abuja" || normalized === "fct (abuja)") {
    return ["city.ilike.%Abuja%", "state.ilike.%FCT%", "state.ilike.%Federal Capital Territory%", "state.ilike.%Abuja%"];
  }
  return [`city.ilike.%${location}%`, `state.ilike.%${location}%`];
}
function matchesLocationFilter(city: string | null | undefined, state: string | null | undefined, venue: string | null | undefined, address: string | null | undefined, location: string) {
  const normalized = location.trim().toLowerCase();
  if (normalized === "fct (abuja)" || normalized === "abuja") return matchesCity(city, "Abuja") || matchesCity(state, "FCT") || matchesCity(state, "Federal Capital Territory") || matchesCity(state, "Abuja");
  const query = location.trim().toLocaleLowerCase();
  return matchesCity(city, location) || matchesCity(state, location) || Boolean(venue?.toLocaleLowerCase().includes(query)) || Boolean(address?.toLocaleLowerCase().includes(query));
}
function matchesEvent(event: DiscoverEvent, filters: DiscoverFilters, search: string, range: { start: string; end: string } | null, boundingBox?: BoundingBox | null) {
  if (filters.categoryId && event.category_id !== filters.categoryId) return false;
  if (typeof filters.isOnline === "boolean" && event.is_online !== filters.isOnline) return false;
  if (filters.isFree && event.participation_model !== "free" && event.participation_model !== "registration") return false;
  if (filters.city && !matchesLocationFilter(event.city, event.state, event.venue_name, event.address, filters.city)) return false;
  if (boundingBox && (event.latitude == null || event.longitude == null || !isWithinBoundingBox({ latitude: event.latitude, longitude: event.longitude }, boundingBox))) return false;
  if (range) {
    const startTime = new Date(event.start_at).getTime();
    const endTime = new Date(event.end_at || event.start_at).getTime();
    if (!Number.isFinite(startTime) || !Number.isFinite(endTime)
      || endTime < new Date(range.start).getTime()
      || startTime > new Date(range.end).getTime()) return false;
  }
  return !search || [event.title, event.description, event.venue_name, event.address, event.city, event.state, event.organizerName, event.category?.name].some((value) => includesQuery(value, search));
}
function rankEvents(events: DiscoverEvent[], filters: DiscoverFilters, categoryFrequency?: Map<string, number>): DiscoverEvent[] {
  const coords = filters.userCoordinates;
  return events.map((event) => ({ ...event, distanceKm: coords && event.latitude != null && event.longitude != null ? calculateDistance(coords, { latitude: event.latitude, longitude: event.longitude }) : undefined }))
    .sort((a, b) => {
      // For You starts with nearby opportunities when a saved location is available,
      // then falls back to category affinity and upcoming/popular relevance.
      if (filters.sortBy === "for_you" && coords) {
        const aIsLocal = a.distanceKm != null && a.distanceKm <= 60;
        const bIsLocal = b.distanceKm != null && b.distanceKm <= 60;
        if (aIsLocal !== bIsLocal) return aIsLocal ? -1 : 1;
        const aDistance = a.distanceKm ?? Number.POSITIVE_INFINITY;
        const bDistance = b.distanceKm ?? Number.POSITIVE_INFINITY;
        if (aIsLocal && bIsLocal && aDistance !== bDistance) return aDistance - bDistance;
      }
      if (filters.sortBy === "for_you" && categoryFrequency) {
        const categoryDifference = (categoryFrequency.get(b.category_id ?? "") ?? 0) - (categoryFrequency.get(a.category_id ?? "") ?? 0);
        if (categoryDifference) return categoryDifference;
      }
      if ((filters.nearMe || filters.sortBy === "nearest") && coords) {
        if (a.distanceKm == null && b.distanceKm != null) return 1;
        if (b.distanceKm == null && a.distanceKm != null) return -1;
        if (a.distanceKm != null && b.distanceKm != null && a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
      }
      if (filters.sortBy === "popular") { const diff = (b.participant_count ?? 0) - (a.participant_count ?? 0); if (diff) return diff; }
      return new Date(a.start_at).getTime() - new Date(b.start_at).getTime() || a.id.localeCompare(b.id);
    });
}

/** Returns bounded, independently paginated Discover feeds and the complete category list. */
export async function getDiscoverData(supabase: SupabaseClient<Database>, filters: DiscoverFilters = {}, options: DiscoverPageOptions = {}): Promise<DiscoverResults> {
  const eventOffset = Math.max(0, options.eventOffset ?? 0);
  const campaignOffset = Math.max(0, options.campaignOffset ?? 0);
  const eventPageSize = Math.min(40, Math.max(1, options.eventPageSize ?? 12));
  const clientRankedFeed = filters.sortBy === "for_you" || (filters.sortBy === "nearest" && Boolean(filters.userCoordinates));
  const eventQueryOffset = clientRankedFeed ? 0 : eventOffset;
  const eventQuerySize = clientRankedFeed ? Math.min(101, eventOffset + eventPageSize + 1) : eventPageSize;
  const campaignPageSize = Math.min(30, Math.max(1, options.campaignPageSize ?? 8));
  const campaignQueryOffset = filters.userCoordinates ? 0 : campaignOffset;
  const campaignQuerySize = filters.userCoordinates ? Math.min(101, campaignOffset + campaignPageSize + 1) : campaignPageSize;
  const includeRecommendations = options.includeRecommendations ?? (eventOffset === 0 && campaignOffset === 0);
  const nowDate = new Date();
  const now = nowDate.toISOString();
  const search = filters.search?.trim().toLocaleLowerCase() ?? "";
  const safeSearch = search.replace(/[,%*()"]/g, " ").trim();
  const range = resolveDateFilterRange(filters.dateFilter);
  const boundingBox = filters.nearMe && filters.userCoordinates ? calculateBoundingBox(filters.userCoordinates, 60) : null;

  let eventQuery = supabase.from("events").select(EVENT_COLUMNS, { count: "exact" }).eq("status", "published").or(`start_at.gte.${now},and(start_at.lt.${now},end_at.gte.${now})`).order(filters.sortBy === "popular" ? "participant_count" : "start_at", { ascending: filters.sortBy !== "popular" });
  if (filters.categoryId) eventQuery = eventQuery.eq("category_id", filters.categoryId);
  if (typeof filters.isOnline === "boolean") eventQuery = eventQuery.eq("is_online", filters.isOnline);
  if (filters.isFree) eventQuery = eventQuery.in("participation_model", ["free", "registration"]);
  if (filters.city) {
    const city = filters.city.replace(/[,%*()"]/g, " ").trim();
    if (city) {
      const locationTerms = normalizedLocationTerms(city);
      eventQuery = eventQuery.or([...locationTerms, `venue_name.ilike.%${city}%`, `address.ilike.%${city}%`].join(","));
    }
  }
  if (boundingBox) {
    eventQuery = eventQuery.gte("latitude", boundingBox.minLat).lte("latitude", boundingBox.maxLat)
      .gte("longitude", boundingBox.minLng).lte("longitude", boundingBox.maxLng);
  }
  if (range) eventQuery = eventQuery.or(
    `and(start_at.lte.${range.end},end_at.gte.${range.start}),and(start_at.gte.${range.start},start_at.lte.${range.end})`
  );
  const hostSearchResult = safeSearch
    ? await supabase.from("profiles").select("id").or(`display_name.ilike.%${safeSearch}%,full_name.ilike.%${safeSearch}%,username.ilike.%${safeSearch}%`).limit(100)
    : null;
  if (hostSearchResult?.error) throw hostSearchResult.error;
  const matchingHostIds = (hostSearchResult?.data ?? []).map((profile) => profile.id);
  if (safeSearch) {
    const searchTerms = [`title.ilike.%${safeSearch}%`, `description.ilike.%${safeSearch}%`, `venue_name.ilike.%${safeSearch}%`, `address.ilike.%${safeSearch}%`, `city.ilike.%${safeSearch}%`, `state.ilike.%${safeSearch}%`];
    if (matchingHostIds.length) searchTerms.push(`creator_id.in.(${matchingHostIds.join(",")})`);
    eventQuery = eventQuery.or(searchTerms.join(","));
  }

  const [categoryResult, eventResult, campaignResult] = await Promise.all([
    supabase.from("event_categories").select("id, name, slug, icon").order("name"),
    eventQuery.range(eventQueryOffset, eventQueryOffset + eventQuerySize - 1),
    supabase.from("campaigns").select("id, event_id, creator_id, title, slug, description, status, views, generations, downloads, participants, created_at", { count: "exact" }).eq("status", "published").order("created_at", { ascending: false }).range(campaignQueryOffset, campaignQueryOffset + campaignQuerySize - 1),
  ]);
  if (eventResult.error) throw eventResult.error;
  if (campaignResult.error) throw campaignResult.error;
  if (categoryResult.error) throw categoryResult.error;

  const categories = categoryResult.data ?? [];
  const weekendRange = resolveDateFilterRange("this_weekend");
  const [weekendResult, nearbyResult, recentResult, popularResult, attendanceResult, recentlyAddedResult] = await Promise.all([
    includeRecommendations && weekendRange
      ? supabase.from("events").select(EVENT_COLUMNS).eq("status", "published")
          .or(`and(start_at.lte.${weekendRange.end},end_at.gte.${weekendRange.start}),and(start_at.gte.${weekendRange.start},start_at.lte.${weekendRange.end})`)
          .or(`start_at.gte.${now},and(start_at.lt.${now},end_at.gte.${now})`)
          .order("start_at", { ascending: true }).limit(12)
      : Promise.resolve({ data: [], error: null }),
    filters.userCoordinates
      ? (() => {
          const box = calculateBoundingBox(filters.userCoordinates!, 60);
          return supabase.from("events").select(EVENT_COLUMNS).eq("status", "published")
            .or(`start_at.gte.${now},and(start_at.lt.${now},end_at.gte.${now})`).gte("latitude", box.minLat).lte("latitude", box.maxLat)
            .gte("longitude", box.minLng).lte("longitude", box.maxLng)
            .order("start_at", { ascending: true }).limit(20);
        })()
      : Promise.resolve({ data: [], error: null }),
    includeRecommendations ? supabase.from("events").select(EVENT_COLUMNS).in("status", ["published", "completed"])
      .lt("end_at", now).gte("end_at", new Date(nowDate.getTime() - 30 * 86400000).toISOString())
      .order("end_at", { ascending: false }).limit(12)
      : Promise.resolve({ data: [], error: null }),
    includeRecommendations ? supabase.from("events").select(EVENT_COLUMNS).eq("status", "published")
      .or(`start_at.gte.${now},and(start_at.lt.${now},end_at.gte.${now})`)
      .order("participant_count", { ascending: false }).limit(20)
      : Promise.resolve({ data: [], error: null }),
    (includeRecommendations || filters.sortBy === "for_you") && filters.viewerUserId
      ? supabase.from("event_participants").select("event_id").eq("user_id", filters.viewerUserId).eq("status", "attended").limit(200)
      : Promise.resolve({ data: [], error: null }),
    includeRecommendations ? supabase.from("events").select(EVENT_COLUMNS).eq("status", "published")
      .or(`start_at.gte.${now},and(start_at.lt.${now},end_at.gte.${now})`)
      .gte("created_at", new Date(nowDate.getTime() - 14 * 86400000).toISOString())
      .order("created_at", { ascending: false }).limit(12)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (weekendResult.error) throw weekendResult.error;
  if (nearbyResult.error) throw nearbyResult.error;
  if (recentResult.error) throw recentResult.error;
  if (attendanceResult.error) throw attendanceResult.error;
  if (popularResult.error) throw popularResult.error;
  if (recentlyAddedResult.error) throw recentlyAddedResult.error;
  const attendedIds = [...new Set((attendanceResult.data ?? []).map((row) => row.event_id).filter((id): id is string => Boolean(id)))];
  const [pastResult, attendedCategoriesResult] = await Promise.all([
    (includeRecommendations || filters.sortBy === "for_you") && attendedIds.length
      ? supabase.from("events").select(EVENT_COLUMNS).in("id", attendedIds).in("status", ["published", "completed"])
          .order("end_at", { ascending: false }).limit(12)
      : Promise.resolve({ data: [], error: null }),
    (includeRecommendations || filters.sortBy === "for_you") && attendedIds.length
      ? supabase.from("events").select("category_id").in("id", attendedIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (pastResult.error) throw pastResult.error;
  if (attendedCategoriesResult.error) throw attendedCategoriesResult.error;
  const categoryFrequency = new Map<string, number>();
  for (const row of attendedCategoriesResult.data ?? []) {
    if (row.category_id) categoryFrequency.set(row.category_id, (categoryFrequency.get(row.category_id) ?? 0) + 1);
  }
  const attendedCategoryIds = [...categoryFrequency.keys()];
  const recommendedResult = includeRecommendations && attendedCategoryIds.length
    ? await supabase.from("events").select(EVENT_COLUMNS).eq("status", "published")
        .in("category_id", attendedCategoryIds)
        .or(`start_at.gte.${now},and(start_at.lt.${now},end_at.gte.${now})`)
        .order("start_at", { ascending: true }).limit(30)
    : { data: [], error: null };
  if (recommendedResult.error) throw recommendedResult.error;

  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  const rawEvents = (eventResult.data ?? []) as unknown as Omit<DiscoverEvent, "category" | "organizerName">[];
  const rawCampaigns = campaignResult.data ?? [];
  const creatorIds = [...new Set([...rawEvents.map((event) => event.creator_id), ...rawCampaigns.map((campaign) => campaign.creator_id).filter((id): id is string => Boolean(id))])];
  const parentEventIds = [...new Set(rawCampaigns.map((campaign) => campaign.event_id).filter((id): id is string => Boolean(id)))];
  const campaignIds = rawCampaigns.map((campaign) => campaign.id);
  const [profilesResult, parentEventsResult, templatesResult] = await Promise.all([
    creatorIds.length ? supabase.from("profiles").select("id, full_name, display_name, username").in("id", creatorIds) : Promise.resolve({ data: [], error: null }),
    parentEventIds.length ? supabase.from("events").select(EVENT_COLUMNS).in("id", parentEventIds).in("status", ["published", "completed"]) : Promise.resolve({ data: [], error: null }),
    campaignIds.length ? supabase.from("campaign_templates").select("id, campaign_id, name, asset_url, width, height, version, is_active, canvas_config").in("campaign_id", campaignIds).eq("is_active", true).order("version", { ascending: false }) : Promise.resolve({ data: [], error: null }),
  ]);
  if (parentEventsResult.error) throw parentEventsResult.error;
  if (templatesResult.error) throw templatesResult.error;

  const profileNameMap = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile.display_name || profile.full_name || profile.username || null]));
  const templateMap = new Map<string, CampaignTemplatePreview>();
  for (const template of templatesResult.data ?? []) if (template.campaign_id && !templateMap.has(template.campaign_id)) templateMap.set(template.campaign_id, template as CampaignTemplatePreview);
  const toEvent = (row: Omit<DiscoverEvent, "category" | "organizerName">): DiscoverEvent => {
    const rawEnd = row.end_at || row.start_at;
    const endMs = rawEnd ? new Date(rawEnd).getTime() : Number.NaN;
    return { ...row, category: row.category_id ? categoryMap.get(row.category_id) ?? null : null, organizerName: profileNameMap.get(row.creator_id) ?? null, isEnded: Number.isFinite(endMs) && endMs <= nowDate.getTime() };
  };
  const eventsById = new Map(((parentEventsResult.data ?? []) as unknown as Omit<DiscoverEvent, "category" | "organizerName">[]).map((row) => [row.id, toEvent(row)]));
  const allFeedEventIds = [...new Set([
    ...rawEvents.map((event) => event.id),
    ...(weekendResult.data ?? []).map((event) => event.id),
    ...(popularResult.data ?? []).map((event) => event.id),
    ...(nearbyResult.data ?? []).map((event) => event.id),
    ...(recentResult.data ?? []).map((event) => event.id),
    ...(pastResult.data ?? []).map((event) => event.id),
    ...(recommendedResult.data ?? []).map((event) => event.id),
    ...(recentlyAddedResult.data ?? []).map((event) => event.id),
  ])];
  const [viewerAttendanceResult, savedEventsResult] = filters.viewerUserId && allFeedEventIds.length
    ? await Promise.all([
        supabase.from("event_participants").select("event_id, status")
          .eq("user_id", filters.viewerUserId).in("event_id", allFeedEventIds),
        supabase.from("saved_events").select("event_id")
          .eq("user_id", filters.viewerUserId).in("event_id", allFeedEventIds),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (viewerAttendanceResult.error) throw viewerAttendanceResult.error;
  if (savedEventsResult.error) throw savedEventsResult.error;
  const viewerStatusByEventId = new Map((viewerAttendanceResult.data ?? []).map((row) => [row.event_id, row.status]));
  const savedEventIds = new Set((savedEventsResult.data ?? []).map((row) => row.event_id));
  const withViewerStatus = (event: DiscoverEvent): DiscoverEvent => ({
    ...event,
    viewerStatus: viewerStatusByEventId.get(event.id) ?? null,
    isSaved: savedEventIds.has(event.id),
  });
  const extraRows = [
    ...(weekendResult.data ?? []),
    ...(popularResult.data ?? []),
    ...(nearbyResult.data ?? []),
    ...(recentResult.data ?? []),
    ...(pastResult.data ?? []),
    ...(recommendedResult.data ?? []),
    ...(recentlyAddedResult.data ?? []),
  ] as unknown as Omit<DiscoverEvent, "category" | "organizerName">[];
  const extraCreatorIds = [...new Set(extraRows.map((row) => row.creator_id))];
  const extraProfilesResult = extraCreatorIds.length
    ? await supabase.from("profiles").select("id, full_name, display_name, username").in("id", extraCreatorIds)
    : { data: [], error: null };
  if (extraProfilesResult.error) throw extraProfilesResult.error;
  for (const profile of extraProfilesResult.data ?? []) profileNameMap.set(profile.id, profile.display_name || profile.full_name || profile.username || null);
  const mapExtra = (rows: unknown): DiscoverEvent[] => ((rows ?? []) as unknown as Omit<DiscoverEvent, "category" | "organizerName">[])
    .map(toEvent);
  const rankedCandidateRows = clientRankedFeed ? mapExtra(nearbyResult.data) : [];
  const eventCandidates = [...new Map([...rawEvents.map(toEvent), ...rankedCandidateRows].map((event) => [event.id, event])).values()];
  const rankedEvents = rankEvents(eventCandidates.filter((event) => matchesEvent(event, filters, search, range, boundingBox)).map(withViewerStatus), filters, categoryFrequency);
  const events = clientRankedFeed
    ? rankedEvents.slice(eventOffset, eventOffset + eventPageSize)
    : rankedEvents;
  const weekendEvents = rankEvents(mapExtra(weekendResult.data).map(withViewerStatus), filters);
  const popularEvents = rankEvents(mapExtra(popularResult.data).map(withViewerStatus), { ...filters, sortBy: "popular" });
  const nearbyEvents = rankEvents(mapExtra(nearbyResult.data).map(withViewerStatus), { ...filters, sortBy: "nearest" });
  const recommendedEvents = rankEvents(mapExtra(recommendedResult.data).map(withViewerStatus), { ...filters, sortBy: filters.userCoordinates ? "nearest" : "upcoming" })
    .sort((a, b) => (categoryFrequency.get(b.category_id ?? "") ?? 0) - (categoryFrequency.get(a.category_id ?? "") ?? 0)
      || (a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY)
      || new Date(a.start_at).getTime() - new Date(b.start_at).getTime()
      || (b.participant_count ?? 0) - (a.participant_count ?? 0));
  const pastAttendanceEvents = mapExtra(pastResult.data).map(withViewerStatus)
    .filter((event) => {
      const rawEnd = event.end_at || event.start_at;
      const endMs = rawEnd ? new Date(rawEnd).getTime() : Number.NaN;
      return Number.isFinite(endMs) && endMs < nowDate.getTime();
    })
    .sort((a, b) => (categoryFrequency.get(b.category_id ?? "") ?? 0) - (categoryFrequency.get(a.category_id ?? "") ?? 0)
      || (b.participant_count ?? 0) - (a.participant_count ?? 0)
      || new Date(b.end_at || b.start_at).getTime() - new Date(a.end_at || a.start_at).getTime());
  const recentlyEndedEvents = mapExtra(recentResult.data).map(withViewerStatus)
    .sort((a, b) => (categoryFrequency.get(b.category_id ?? "") ?? 0) - (categoryFrequency.get(a.category_id ?? "") ?? 0)
      || (b.participant_count ?? 0) - (a.participant_count ?? 0)
      || new Date(b.end_at || b.start_at).getTime() - new Date(a.end_at || a.start_at).getTime());
  const recentlyAddedEvents = rankEvents(mapExtra(recentlyAddedResult.data).map(withViewerStatus), filters)
    .sort((a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime());


  // Campaigns attached to completed events stay discoverable for attendee memories and "I was there" artwork.
  const campaigns = rawCampaigns.flatMap((campaign) => {
    const parent = campaign.event_id ? eventsById.get(campaign.event_id) : null;
    if (!parent) return [];
    const ended = Boolean(parent.isEnded);
    const campaignFilters = ended ? { ...filters, dateFilter: "all" as const, nearMe: false, userCoordinates: undefined } : filters;
    if (!matchesEvent(parent, { ...campaignFilters, search: undefined }, "", ended ? null : range, ended ? null : boundingBox)) return [];
    if (search && ![campaign.title, campaign.description, parent.title, parent.description, parent.venue_name, parent.address, parent.city, parent.state, parent.organizerName, profileNameMap.get(campaign.creator_id ?? "") ?? null, parent.category?.name].some((value) => includesQuery(value, search))) return [];
    return [{ ...campaign, event: { ...parent, category: parent.category }, template: templateMap.get(campaign.id) ?? null } as DiscoverCampaign];
  }).sort((a, b) => {
    if (filters.userCoordinates) {
      const distanceFor = (campaign: DiscoverCampaign) => campaign.event?.latitude != null && campaign.event.longitude != null
        ? calculateDistance(filters.userCoordinates!, { latitude: campaign.event.latitude, longitude: campaign.event.longitude })
        : Number.POSITIVE_INFINITY;
      const aDistance = distanceFor(a);
      const bDistance = distanceFor(b);
      const aIsLocal = aDistance <= 60;
      const bIsLocal = bDistance <= 60;
      if (aIsLocal !== bIsLocal) return aIsLocal ? -1 : 1;
      if (aIsLocal && bIsLocal && aDistance !== bDistance) return aDistance - bDistance;
    }
    const categoryScore = (campaign: DiscoverCampaign) => categoryFrequency.get(campaign.event?.category?.id ?? "") ?? 0;
    const categoryDifference = categoryScore(b) - categoryScore(a);
    if (categoryDifference) return categoryDifference;
    return new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime()
      || (Number(b.views ?? 0) + Number(b.generations ?? 0) + Number(b.downloads ?? 0)) - (Number(a.views ?? 0) + Number(a.generations ?? 0) + Number(a.downloads ?? 0));
  });

  const rankedCampaigns = filters.userCoordinates ? campaigns.slice(campaignOffset, campaignOffset + campaignPageSize) : campaigns;
  const eventsHasMore = clientRankedFeed
    ? rankedEvents.length > eventOffset + eventPageSize
    : eventOffset + eventPageSize < (eventResult.count ?? 0);
  const campaignsHasMore = filters.userCoordinates
    ? campaigns.length > campaignOffset + campaignPageSize
    : campaignOffset + campaignPageSize < (campaignResult.count ?? 0);
  return { events, campaigns: rankedCampaigns, weekendEvents, popularEvents, nearbyEvents, recommendedEvents, pastAttendanceEvents, recentlyEndedEvents, recentlyAddedEvents, categories, eventsHasMore, campaignsHasMore };
}
