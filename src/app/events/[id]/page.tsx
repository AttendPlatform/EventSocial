
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  Globe2,
  MapPin,
  Share2,
} from "lucide-react";

import { createClient } from "@/lib/supabase/server";
import { isEventSaved } from "@/services/saved.service";
import { getUserEventAttendance } from "@/services/attendance.service";
import { getSocialAttendanceForEvents, getUserConnections } from "@/services/social-discovery.service";
import type { Event } from "@/types/home";
import type { SocialAttendanceMap, FriendAttendingSummary } from "@/types/social";

import AvatarStack from "@/components/ui/AvatarStack";
import { FriendsAttendingBadge } from "@/components/social";
import { MapPreview } from "@/components/location/MapPreview";
import {
  ExpandableEventCover,
  EventPrimaryAction,
  CancelRsvpModal,
  RegistrationModal,
  MobileEventActionBar,
  EventAttendanceProvider,
} from "@/components/events";
import { isConversionFunnelVisitor } from "@/lib/campaigns/funnel";
import { createServiceClient } from "@/lib/notifications/engine";
import { getSiteHost, getSiteUrl } from "@/lib/site";
import {
  getOfficialFullName,
  getPublicDisplayName,
} from "@/lib/utils/profile-names";
import { CampaignCard } from "@/components/campaigns/CampaignCard";
import type { CampaignCardData } from "@/types/campaigns";
import EventSharePrompt from "@/components/events/EventSharePrompt";
import EventCard from "@/components/home/EventCard";
import SaveButton from "@/components/ui/SaveButton";
import ShareButton from "@/components/ui/ShareButton";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getSafeHttpUrl(value: string | null | undefined) {
  if (!value) return null;

  try {
    const candidate = /^https?:\/\//i.test(value.trim())
      ? value.trim()
      : `https://${value.trim()}`;
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return {
      title: "Event Details | EventSocial",
    };
  }
  const supabase = await createClient();
  const { data: event } = await supabase
    .from("events")
    .select("id, title, description, cover_image")
    .eq("id", id)
    .eq("status", "published")
    .maybeSingle();

  if (!event) {
    return {
      title: "Event Details | EventSocial",
    };
  }

  const description = event.description || "Join this event on EventSocial.";
  const eventUrl = `${getSiteUrl()}/events/${event.id}`;

  return {
    title: `${event.title} | EventSocial`,
    description,
    alternates: {
      canonical: eventUrl,
    },
    openGraph: {
      type: "website",
      siteName: "EventSocial",
      title: event.title,
      description,
      url: eventUrl,
      images: event.cover_image ? [event.cover_image] : [],
    },
    twitter: {
      card: event.cover_image ? "summary_large_image" : "summary",
      title: event.title,
      description,
      images: event.cover_image ? [event.cover_image] : undefined,
    },
  };
}

type EventRecord = {
  id: string;
  creator_id: string;
  category_id: string | null;
  title: string;
  slug: string;
  description: string | null;
  cover_image: string | null;
  venue_name: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  location_place_id?: string | null;
  is_online: boolean;
  online_url: string | null;
  start_at: string;
  end_at: string | null;
  status: string;
  participant_count: number;
  participation_model: string;
  participation_config: unknown;
  allow_participant_campaigns: boolean;
  event_categories?: Event["event_categories"];
};

type ProfileRecord = {
  id?: string;
  username?: string | null;
  display_name?: string | null;
  full_name?: string | null;
  avatar_url?: string | null;
  is_verified?: boolean | null;
  verified?: boolean | null;
};

type CampaignRecord = {
  id: string;
  event_id: string;
  title: string;
  slug: string;
  description: string | null;
  status: string;
  views: number;
  generations: number;
  downloads: number;
  participants: number;
  campaign_templates?: {
    id: string;
    asset_url: string | null;
    is_active: boolean;
  }[] | null;
  events?: {
    id: string;
    title: string;
    slug: string | null;
    cover_image: string | null;
    start_at: string | null;
    end_at: string | null;
    venue_name: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    country: string | null;
    is_online: boolean | null;
    participant_count: number | null;
    category: { id: string; name: string; slug: string } | null;
  } | null;
};

function formatDate(value: string | null | undefined) {
  if (!value) return "Date to be announced";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Date to be announced";

  return new Intl.DateTimeFormat("en-NG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatTime(value: string | null | undefined) {
  if (!value) return "Time to be announced";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Time to be announced";

  return new Intl.DateTimeFormat("en-NG", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function getCalendarDate(value: Date) {
  return value.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function getParticipationConfig(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}

function getExternalUrl(config: Record<string, unknown>) {
  const candidates = [
    config.external_url,
    config.registration_url,
    config.ticket_url,
    config.url,
  ];

  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;

    try {
      const url = new URL(candidate);

      if (url.protocol === "https:" || url.protocol === "http:") {
        return url.toString();
      }
    } catch {
      // Ignore invalid URLs.
    }
  }

  return null;
}


export default async function PublicEventPage({
  params,
  searchParams,
}: PageProps) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    notFound();
  }
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const isFromFunnel = isConversionFunnelVisitor(resolvedSearchParams);
  const supabase = await createClient();

  // Public visitors can only access published events.
  const { data: rawEvent, error: eventError } = await supabase
    .from("events")
    .select(`
      id,
      creator_id,
      category_id,
      title,
      slug,
      description,
      cover_image,
      venue_name,
      address,
      city,
      state,
      country,
      latitude,
      longitude,
      location_place_id,
      is_online,
      online_url,
      start_at,
      end_at,
      status,
      participant_count,
      participation_model,
      participation_config,
      allow_participant_campaigns
    `)
    .eq("id", id)
    .eq("status", "published")
    .maybeSingle();

  if (eventError) {
    throw new Error("Unable to load this event. Please try again.");
  }

  if (!rawEvent) {
    notFound();
  }

  const event = rawEvent as unknown as EventRecord;

  // Fetch page data in parallel.
  let relatedEventsQuery = supabase.from("events")
    .select("id, title, description, cover_image, start_at, city, state, venue_name, is_online, participant_count, category_id")
    .eq("status", "published").neq("id", event.id)
    .gte("start_at", new Date().toISOString())
    .order("start_at", { ascending: true }).limit(6);
  if (event.category_id) relatedEventsQuery = relatedEventsQuery.eq("category_id", event.category_id);

  const [categoryResult, profileResult, campaignsResult, authResult, relatedEventsResult] =
    await Promise.all([
      event.category_id
        ? supabase
            .from("event_categories")
            .select("id, name, slug")
            .eq("id", event.category_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),

      supabase
        .from("profiles")
        .select("*")
        .eq("id", event.creator_id)
        .maybeSingle(),

      supabase
        .from("campaigns")
        .select(`
          id,
          event_id,
          title,
          slug,
          description,
          status,
          views,
          generations,
          downloads,
          participants,
          campaign_templates (
            id,
            asset_url,
            is_active
          )
        `)
        .eq("event_id", event.id)
        .eq("status", "published")
        .order("created_at", { ascending: false }),

      supabase.auth.getUser(),
      relatedEventsQuery,
    ]);

  const category = categoryResult.data;
  const profile = (profileResult.data ?? {}) as ProfileRecord;
  const user = authResult.data?.user ?? null;
  const isCreator = Boolean(user && user.id === event.creator_id);

  const [isSaved, userAttendance, socialAttendanceMap, rawShareConnections, viewerProfileResult] = await Promise.all([
    user ? isEventSaved(event.id, user.id) : Promise.resolve(false),
    user ? getUserEventAttendance(event.id, user.id) : Promise.resolve(null),
    user
      ? getSocialAttendanceForEvents(user.id, [event.id])
      : Promise.resolve<SocialAttendanceMap>({}),
    user ? getUserConnections(50).catch((): FriendAttendingSummary[] => []) : Promise.resolve<FriendAttendingSummary[]>([]),
    user
      ? supabase
          .from("profiles")
          .select("full_name, name, display_name")
          .eq("id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  let shareConnections = user
    ? rawShareConnections.filter((connection) => connection.user_id !== user.id)
    : [];

  if (user && shareConnections.length > 0) {
    const candidateIds = shareConnections.map((connection) => connection.user_id);
    try {
      if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
        const serviceClient = createServiceClient();
        const [{ data: blockedByViewer }, { data: blockedViewer }] = await Promise.all([
          serviceClient
            .from("profile_blocks")
            .select("blocked_profile_id")
            .eq("blocker_id", user.id)
            .in("blocked_profile_id", candidateIds),
          serviceClient
            .from("profile_blocks")
            .select("blocker_id")
            .eq("blocked_profile_id", user.id)
            .in("blocker_id", candidateIds),
        ]);
        const blockedIds = new Set<string>([
          ...(blockedByViewer ?? []).map((row) => row.blocked_profile_id),
          ...(blockedViewer ?? []).map((row) => row.blocker_id),
        ]);
        shareConnections = shareConnections.filter((connection) => !blockedIds.has(connection.user_id));
      } else {
        const { data: blockedByViewer } = await supabase
          .from("profile_blocks")
          .select("blocked_profile_id")
          .eq("blocker_id", user.id)
          .in("blocked_profile_id", candidateIds);
        const blockedIds = new Set((blockedByViewer ?? []).map((row) => row.blocked_profile_id));
        shareConnections = shareConnections.filter((connection) => !blockedIds.has(connection.user_id));
      }
    } catch {
      // Keep available connections if block lookup is unavailable.
    }
  }
  const friendsAttending = socialAttendanceMap[event.id] ?? [];

  const attendanceStatus =
    userAttendance && userAttendance.status !== "cancelled"
      ? (userAttendance.status as "attending" | "registered" | "ticketed")
      : "none";

  const organizerName = getPublicDisplayName(profile, null, "Event organizer");
  const officialUserName = getOfficialFullName(
    viewerProfileResult.data,
    user
  );

  const organizerInitial =
    organizerName.replace(/^@/, "").trim().charAt(0).toUpperCase() || "O";

  const isVerified = Boolean(profile.is_verified ?? profile.verified);

  const locationLabel = event.is_online
    ? "Online event"
    : [
        event.venue_name,
        event.address,
        event.city,
        event.state,
        event.country,
      ]
        .filter(Boolean)
        .filter((value, index, values) => values.indexOf(value) === index)
        .join(", ") || "Location to be announced";

  const participationConfig = getParticipationConfig(
    event.participation_config
  );

  const externalUrl = getExternalUrl(participationConfig);
  const participationModel = event.participation_model.toLowerCase();

  const startDate = new Date(event.start_at);
  const validStartDate = !Number.isNaN(startDate.getTime());
  const endDate = event.end_at ? new Date(event.end_at) : null;
  const hasValidEndDate = Boolean(endDate && !Number.isNaN(endDate.getTime()));

  const calendarEnd =
    hasValidEndDate
      ? endDate
      : validStartDate
        ? new Date(startDate.getTime() + 2 * 60 * 60 * 1000)
        : null;

  const eventUrl = `${getSiteUrl()}/events/${event.id}`;

  const escapeCalendarText = (value: string) =>
    value
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n/g, "\\n")
      .replace(/,/g, "\\,")
      .replace(/;/g, "\\;");

  const calendarContent =
    validStartDate && calendarEnd
      ? [
          "BEGIN:VCALENDAR",
          "VERSION:2.0",
          "PRODID:-//EventSocial//Event Calendar//EN",
          "CALSCALE:GREGORIAN",
          "BEGIN:VEVENT",
          `UID:${event.id}@${getSiteHost()}`,
          `DTSTAMP:${getCalendarDate(new Date())}`,
          `DTSTART:${getCalendarDate(startDate)}`,
          `DTEND:${getCalendarDate(calendarEnd)}`,
          `SUMMARY:${escapeCalendarText(event.title)}`,
          `DESCRIPTION:${escapeCalendarText(event.description ?? "")}`,
          `LOCATION:${escapeCalendarText(locationLabel)}`,
          `URL:${eventUrl}`,
          "END:VEVENT",
          "END:VCALENDAR",
        ].join("\r\n")
      : null;

  const calendarUrl = validStartDate && calendarEnd
    ? `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(event.title)}&dates=${getCalendarDate(startDate)}/${getCalendarDate(calendarEnd)}&details=${encodeURIComponent(event.description ?? "")}&location=${encodeURIComponent(locationLabel)}&sprop=${encodeURIComponent(`website:${eventUrl}`)}`
    : null;

  // Campaigns remain separate from event attendance.
  const campaigns = (campaignsResult.data ?? []) as unknown as CampaignRecord[];
  // The parent event is already loaded for this page. Attach its display
  // metadata to each campaign so the shared CampaignCard can render its
  // description, event date/time, location and participation footer without
  // relying on a second PostgREST relationship lookup.
  const campaignCards = campaigns.map((campaign) => ({
    ...campaign,
    events: {
      id: event.id,
      title: event.title,
      slug: event.slug,
      cover_image: event.cover_image,
      start_at: event.start_at,
      end_at: event.end_at,
      venue_name: event.venue_name,
      address: event.address,
      city: event.city,
      state: event.state,
      country: event.country,
      is_online: event.is_online,
      participant_count: event.participant_count,
      category: category
        ? { id: category.id, name: category.name, slug: category.slug }
        : null,
    },
  }));
  const campaignsUnavailable = Boolean(campaignsResult.error);
  const relatedEvents = (relatedEventsResult.data ?? []) as Array<{
    id: string; title: string; description: string | null; cover_image: string | null;
    start_at: string | null; city: string | null; state: string | null;
    venue_name: string | null; is_online: boolean | null; participant_count: number | null;
    category_id: string | null;
  }>;
  const eventStructuredData = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    ...(event.description ? { description: event.description } : {}),
    ...(event.cover_image ? { image: [event.cover_image] } : {}),
    ...(validStartDate ? { startDate: startDate.toISOString() } : {}),
    ...(endDate && !Number.isNaN(endDate.getTime())
      ? { endDate: endDate.toISOString() }
      : {}),
    url: eventUrl,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: event.is_online
      ? "https://schema.org/OnlineEventAttendanceMode"
      : "https://schema.org/OfflineEventAttendanceMode",
    location: event.is_online
      ? {
          "@type": "VirtualLocation",
          url: getSafeHttpUrl(event.online_url) || eventUrl,
        }
      : {
          "@type": "Place",
          name: event.venue_name || locationLabel,
          ...((event.address || event.city || event.state || event.country)
            ? {
                address: {
                  "@type": "PostalAddress",
                  ...(event.address ? { streetAddress: event.address } : {}),
                  ...(event.city ? { addressLocality: event.city } : {}),
                  ...(event.state ? { addressRegion: event.state } : {}),
                  ...(event.country ? { addressCountry: event.country } : {}),
                },
              }
            : {}),
        },
    organizer: {
      "@type": "Person",
      name: organizerName,
      url: `${getSiteUrl()}/profile/${event.creator_id}`,
    },
  };

  return (
    <main data-event-detail-page className="min-h-screen bg-[#f7f8fc] pb-40 text-slate-900 md:pb-24 lg:pb-12 dark:bg-neutral-950 dark:text-neutral-100">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(eventStructuredData).replace(/</g, "\\u003c") }} />
      <EventAttendanceProvider eventId={event.id} eventTitle={event.title} participationModel={participationModel} externalUrl={externalUrl} isLoggedIn={Boolean(user)} initialStatus={attendanceStatus} eventStatus={event.status} participationConfig={participationConfig} userName={officialUserName} userEmail={user?.email || ""} shareConnections={shareConnections}>
        <CancelRsvpModal />
        <RegistrationModal />
        <EventSharePrompt eventId={event.id} eventTitle={event.title} coverImage={event.cover_image} connections={shareConnections} />
        <section className="relative mx-auto w-full max-w-5xl bg-slate-950 lg:max-w-7xl lg:overflow-hidden lg:rounded-b-2xl">
          <ExpandableEventCover src={event.cover_image} alt={event.title + " cover photo"} />
          <Link href="/discover" aria-label="Back to Discover" className="absolute left-4 top-5 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-slate-950/25 text-white shadow-sm backdrop-blur-sm transition-colors hover:bg-slate-950/45 sm:left-6 sm:top-6"><ArrowLeft className="h-4 w-4" /></Link>
        </section>

        <div data-event-detail-content className="relative z-10 mx-auto -mt-5 max-w-5xl rounded-t-[1.5rem] border border-slate-200 bg-white px-4 pb-10 pt-5 shadow-[0_-8px_32px_rgba(30,41,59,0.08)] sm:-mt-7 sm:rounded-t-[1.75rem] sm:px-7 sm:pt-7 lg:-mt-10 lg:max-w-7xl lg:rounded-t-[2rem] lg:px-12 lg:pb-16 lg:pt-10 lg:shadow-[0_-16px_48px_rgba(15,23,42,0.10)] dark:border-neutral-800 dark:bg-neutral-900">
          {isFromFunnel && <div className="mb-5 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900 dark:text-violet-200">Personalized your campaign graphic? Secure your official RSVP below to confirm attendance.</div>}

          <div className="lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(360px,0.8fr)] lg:items-start lg:gap-x-12 xl:gap-x-16">
          <section className="border-b border-slate-200 pb-5 lg:border-0 lg:pb-0 lg:pt-3">
            {category?.name && <span className="inline-flex rounded-full bg-violet-100 px-3 py-1 text-xs font-semibold text-violet-800">{category.name}</span>}
            <div className="mt-3 flex items-start justify-between gap-3">
              <h1 className="min-w-0 flex-1 text-[25px] font-bold leading-tight tracking-tight text-[#111b43] sm:text-3xl lg:text-4xl lg:leading-[1.08] xl:text-[2.75rem]">{event.title}</h1>
              <div className="flex shrink-0 items-center gap-2 pt-0.5">
                <div className="hidden lg:inline-flex">
                  <ShareButton title={event.title} path={`/events/${event.id}`} sourceType="event" />
                </div>
                <SaveButton targetId={event.id} targetType="event" initialSaved={isSaved} />
              </div>
            </div>
            {event.description && <p className="mt-3 line-clamp-3 whitespace-pre-wrap break-words text-sm leading-[1.6] text-slate-600 sm:text-base lg:mt-5 lg:max-w-2xl lg:text-base lg:leading-7">{event.description}</p>}
            {isCreator && <Link href={"/dashboard/events/" + event.id} className="mt-2 inline-flex rounded-full border border-violet-200 px-3 py-1.5 text-xs font-semibold text-violet-700">Manage event</Link>}
            <div className="mt-4">
              <p className="mb-2 text-xs font-medium text-slate-500">Organized by</p>
              <div className="flex min-w-0 items-center gap-3">
                <Link href={"/profile/" + event.creator_id} aria-label={`View ${organizerName}'s profile`} className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-violet-100 text-sm font-bold text-violet-700 ring-offset-2 transition hover:ring-2 hover:ring-violet-300">
                  {profile.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={profile.avatar_url} alt={organizerName} className="h-full w-full object-cover" />
                  ) : organizerInitial}
                </Link>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link href={"/profile/" + event.creator_id} className="truncate text-sm font-semibold text-[#111b43] hover:text-violet-700">{organizerName}</Link>
                    {isVerified && <CheckCircle2 className="h-4 w-4 shrink-0 fill-violet-600 text-white" aria-label="Verified organizer" />}
                    {isCreator && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">You</span>}
                  </div>
                  {profile.username && <p className="mt-0.5 text-xs text-slate-500">@{profile.username.replace(/^@/, "")}</p>}
                </div>
                <Link href={"/profile/" + event.creator_id} className="shrink-0 text-xs font-semibold text-violet-700">{isCreator ? "Your profile" : "View profile"}</Link>
              </div>
            </div>
          </section>

          <div className="lg:mt-0 lg:space-y-0 lg:rounded-2xl lg:border lg:border-slate-200 lg:bg-slate-50/70 lg:p-6">
          <section className="space-y-4 border-b border-slate-200 py-4 lg:pt-1">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-violet-50 text-violet-700"><CalendarDays className="h-5 w-5" /></div>
              <div className="min-w-0"><p className="text-sm font-semibold text-[#111b43]">{formatDate(event.start_at)}</p><p className="mt-0.5 text-xs text-slate-500">{formatTime(event.start_at)}{hasValidEndDate ? " - " + formatTime(event.end_at) : ""}</p></div>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-violet-50 text-violet-700">{event.is_online ? <Globe2 className="h-5 w-5" /> : <MapPin className="h-5 w-5" />}</div>
              <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-[#111b43]">{event.is_online ? "Online event" : [event.city, event.state].filter(Boolean).join(", ") || event.venue_name || "Location to be announced"}</p><p className="mt-0.5 truncate text-xs text-slate-500">{locationLabel}</p></div>
            </div>
            {event.is_online ? (
              getSafeHttpUrl(event.online_url) ? (
                <a href={getSafeHttpUrl(event.online_url)!} target="_blank" rel="noopener noreferrer" className="ml-14 inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700">
                  <ExternalLink className="h-3.5 w-3.5" /> View link
                </a>
              ) : (
                <p className="pl-14 text-xs text-slate-500">Online link not yet provided by the organizer.</p>
              )
            ) : (
              <details id="event-map" className="pl-14">
                <summary className="cursor-pointer list-none text-xs font-semibold text-violet-700">View map</summary>
                <div className="mt-3">
                  <MapPreview location={{ venue_name: event.venue_name, address: event.address, city: event.city, state: event.state, country: event.country, latitude: event.latitude, longitude: event.longitude, place_id: event.location_place_id ?? null, is_online: event.is_online, online_url: event.online_url }} height={250} className="border-slate-200" />
                </div>
              </details>
            )}
          </section>

          <section className="border-b border-slate-200 py-4">
            <p className="mb-3 text-sm font-semibold text-[#111b43]">Community</p>
            <div className="flex items-center gap-3">
              <AvatarStack eventId={event.id} fallbackCount={event.participant_count} label="attending" />
              {friendsAttending.length > 0 && <div className="min-w-0 flex-1"><FriendsAttendingBadge friends={friendsAttending} /></div>}
            </div>
          </section>

          <div className="border-b border-slate-200 py-4 lg:last:border-b-0 lg:last:pb-0">
            <EventPrimaryAction
              eventId={event.id}
              eventTitle={event.title}
              participationModel={participationModel}
              externalUrl={externalUrl}
              isLoggedIn={Boolean(user)}
              initialStatus={attendanceStatus}
              eventStatus={event.status}
              participationConfig={participationConfig}
              userName={officialUserName}
              userEmail={user?.email || ""}
            />
          </div>

          {calendarContent && calendarUrl && <div className="grid grid-cols-2 gap-2 border-b border-slate-200 py-4 lg:last:border-b-0 lg:last:pb-0">
            <a href={"data:text/calendar;charset=utf-8," + encodeURIComponent(calendarContent)} download={`${(event.slug || event.id).replace(/[^a-zA-Z0-9-_]/g, "-")}.ics`} className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-medium text-slate-700"><CalendarDays className="h-4 w-4" /> Download .ics</a>
            <a href={calendarUrl} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-medium text-slate-700"><ExternalLink className="h-4 w-4" /> Google Calendar</a>
          </div>}

          </div>
          </div>

          <nav className="sticky top-0 z-20 -mx-4 mt-2 flex overflow-x-auto border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:-mx-7 sm:px-7 lg:-mx-12 lg:mt-12 lg:px-12" aria-label="Event detail sections">
            <a href="#about-event" className="shrink-0 whitespace-nowrap border-b-2 border-violet-600 px-4 py-3 text-xs font-semibold text-violet-700">About</a>
            <a href="#event-campaigns" className="shrink-0 whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-500">Campaigns ({campaigns.length})</a>
            {relatedEvents.length > 0 && (
              <a href="#related-events" className="shrink-0 whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-500">Related Events ({relatedEvents.length})</a>
            )}
          </nav>

          <section id="about-event" className="scroll-mt-20 pt-5">
            <h2 className="text-lg font-bold text-[#111b43]">About this event</h2>
            {event.description ? <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600 [overflow-wrap:anywhere]">{event.description}</p> : <p className="mt-2 text-sm leading-6 text-slate-500">The organizer has not added an event description yet.</p>}
          </section>

          <section id="event-campaigns" className="scroll-mt-20 mt-7 border-t border-slate-200 pt-5">
            <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold text-[#111b43]">Campaigns</h2>{(event.allow_participant_campaigns || isCreator) && <Link href={"/events/" + event.id + "/campaigns/create"} className="text-xs font-semibold text-violet-700">Create campaign</Link>}</div>
            {campaignsUnavailable ? <p className="mt-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Campaigns are temporarily unavailable. Please try again later.</p> : campaigns.length > 0 ? (
              <div className="mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3">
                {campaignCards.map((campaign) => <div key={campaign.id} className="w-[min(88vw,440px)] shrink-0 snap-start sm:w-[440px]"><CampaignCard campaign={campaign as unknown as CampaignCardData} layout="horizontal" ctaVariant="participate" showParentEvent={false} showSaveButton={false} showParticipantBadge={false} /></div>)}
              </div>
            ) : <div className="mt-3 rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center"><p className="text-sm font-semibold text-slate-800">No published campaigns yet</p><p className="mt-1 text-xs text-slate-500">{event.allow_participant_campaigns ? "Be the first to create a campaign for this event." : "The organizer has not published a campaign for this event yet."}</p>{(event.allow_participant_campaigns || isCreator) && <Link href={"/events/" + event.id + "/campaigns/create"} className="mt-3 inline-flex rounded-full bg-violet-600 px-4 py-2 text-xs font-semibold text-white">Create a campaign</Link>}</div>}
          </section>

          {(event.allow_participant_campaigns || isCreator) && (
            <section className="mt-5 overflow-hidden rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 via-white to-purple-50 p-5 sm:p-6">
              <span className="inline-flex rounded-full bg-violet-100 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-violet-800">Make it yours</span>
              <h3 className="mt-2 text-lg font-bold tracking-tight text-[#111b43] sm:text-xl">Create your version of this event</h3>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">Create a campaign and share this event with your connections.</p>
              <Link href={"/events/" + event.id + "/campaigns/create"} className="mt-3 inline-flex items-center justify-center gap-2 rounded-full bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-700">
                Create campaign <Share2 className="h-4 w-4" />
              </Link>
            </section>
          )}

          {relatedEvents.length > 0 && <section id="related-events" className="scroll-mt-20 mt-7 border-t border-slate-200 pt-5">
            <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold text-[#111b43]">Related Events</h2><Link href="/discover" className="text-xs font-semibold text-violet-700">See all ›</Link></div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {relatedEvents.map((relatedEvent) => <EventCard key={relatedEvent.id} event={{ ...relatedEvent, event_categories: category ?? null } as Event} />)}
            </div>
          </section>}
        </div>

        <MobileEventActionBar eventId={event.id} eventTitle={event.title} startDate={event.start_at} participationModel={participationModel} externalUrl={externalUrl} isLoggedIn={Boolean(user)} eventStatus={event.status} isSaved={isSaved} />
      </EventAttendanceProvider>
    </main>
  );
}
