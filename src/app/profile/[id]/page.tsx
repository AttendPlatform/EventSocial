import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AtSign, CalendarDays, Eye, Globe, MapPin } from "lucide-react";
import {
  getCurrentUserProfile,
  getProfileById,
  getPublicProfileActivity,
  isProfileBlockedByCurrentUser,
} from "@/services";
import { ProfileActions } from "./profile-actions";
import { ProfileTabs } from "./profile-tabs";
import { ProfilePrivacySettings } from "./profile-privacy-settings";
import { ProfileShareCard } from "./profile-share-card";
import { DEFAULT_SOCIAL_IMAGE, getSiteUrl } from "@/lib/site";

function getProfileDisplayName(profile: {
  display_name?: string | null;
  full_name?: string | null;
  name?: string | null;
}) {
  return (
    profile.display_name ||
    profile.full_name ||
    profile.name ||
    "EventSocial member"
  );
}

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{
    preview?: string | string[];
    tab?: string | string[];
  }>;
}

export async function generateMetadata({
  params,
}: Pick<PageProps, "params">): Promise<Metadata> {
  const { id } = await params;
  const profile = await getProfileById(id);

  if (!profile) {
    return { title: "Profile | EventSocial" };
  }

  const name = getProfileDisplayName(profile);
  const description =
    profile.bio?.trim() ||
    `Discover ${name}'s events and community activity on EventSocial.`;
  const imageUrl =
    profile.cover_url?.trim() || profile.avatar_url?.trim() || undefined;
  const url = `${getSiteUrl()}/profile/${encodeURIComponent(id)}`;

  return {
    title: `${name} | EventSocial`,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "profile",
      siteName: "EventSocial",
      title: name,
      description,
      url,
      images: imageUrl ? [{ url: imageUrl, alt: name }] : [DEFAULT_SOCIAL_IMAGE],
    },
    twitter: {
      card: imageUrl ? "summary_large_image" : "summary",
      title: name,
      description,
      images: imageUrl ? [imageUrl] : [DEFAULT_SOCIAL_IMAGE.url],
    },
  };
}

function dateLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently";
  return new Intl.DateTimeFormat("en-NG", {
    month: "long",
    year: "numeric",
  }).format(date);
}

function safeWebsite(value: string | null) {
  if (!value) return null;

  try {
    const trimmed = value.trim();
    if (!trimmed) return null;

    const url = new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    );

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }

    return {
      href: url.toString(),
      label: url.hostname.replace(/^www\./, ""),
    };
  } catch {
    return null;
  }
}

function safeTwitter(value: string | null) {
  if (!value) return null;

  let raw = value.trim();
  if (!raw) return null;

  if (/^https?:\/\//i.test(raw) || /^(www\.)?(x|twitter)\.com\//i.test(raw)) {
    try {
      const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
      if (host !== "x.com" && host !== "twitter.com") {
        return null;
      }
      raw = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
    } catch {
      return null;
    }
  }

  const handle = raw.replace(/^@/, "").replace(/\/+$/, "").trim();
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) {
    return null;
  }

  return {
    href: `https://x.com/${handle}`,
    label: `@${handle}`,
  };
}

async function getServerNowTimestamp(): Promise<number> {
  return Date.now();
}

export default async function PublicProfilePage({
  params,
  searchParams,
}: PageProps) {
  const { id } = await params;
  const [query, { user }, profile, nowTimestamp] = await Promise.all([
    searchParams ??
      Promise.resolve({
        preview: undefined,
        tab: undefined,
      }),
    getCurrentUserProfile(),
    getProfileById(id),
    getServerNowTimestamp(),
  ]);

  if (!profile) notFound();

  const previewParam = Array.isArray(query.preview)
    ? query.preview[0]
    : query.preview;

  const tabParam = Array.isArray(query.tab)
    ? query.tab[0]
    : query.tab;

  const isPreview = previewParam === "1" && user?.id === id;
  const isOwner = user?.id === id && !isPreview;

  if (
    !isOwner &&
    !isPreview &&
    (await isProfileBlockedByCurrentUser(id, user?.id ?? null))
  ) {
    notFound();
  }

  const activity = await getPublicProfileActivity(
    id,
    isOwner,
    profile.attendance_visibility ?? "public",
    user?.id ?? null
  );

  const name = getProfileDisplayName(profile);

  const username = profile.username ?? null;
  const website = safeWebsite(profile.website);
  const twitter = safeTwitter(profile.twitter);

  const location =
    profile.location ||
    [profile.city, profile.state, profile.country]
      .filter(Boolean)
      .join(", ");

  const hostedEvents = activity.createdEvents;
  const attendedEvents = activity.attendedEvents;
  const createdCampaigns = activity.createdCampaigns;
  const joinedCampaigns = activity.joinedCampaigns;
  const attendanceRecords = activity.attendanceRecords;

  const upcomingCount = hostedEvents.filter(
    (event) =>
      !event.start_at ||
      new Date(event.start_at).getTime() >= nowTimestamp
  ).length;

  const initials =
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "E";

  const activityIsPublic =
    profile.attendance_visibility === "public" ||
    (profile.attendance_visibility === "connections" &&
      activity.viewerCanSeeConnections) ||
    attendedEvents.length > 0 ||
    joinedCampaigns.length > 0;

  return (
    <div className="min-h-screen bg-[#fafafa] pb-12 dark:bg-neutral-950">
      {isPreview && (
        <div className="border-b border-violet-200 bg-violet-50 dark:border-violet-800/60 dark:bg-violet-950/40">
          <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-6">
            <span className="inline-flex items-center gap-2 font-medium text-violet-900 dark:text-violet-200">
              <Eye className="h-4 w-4 text-violet-700 dark:text-violet-300" />
              Viewing your profile as a visitor sees it.
            </span>
            <Link
              href={`/profile/${id}`}
              className="font-semibold text-violet-800 underline-offset-2 hover:underline dark:text-violet-300"
            >
              Return to owner view
            </Link>
          </div>
        </div>
      )}

      <section className="border-b border-[#e5e5e5] bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <div className="relative h-[180px] overflow-hidden bg-[#ede9fe] sm:h-[240px] dark:bg-violet-950/60">
          {profile.cover_url ? (
            <img
              src={profile.cover_url}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <>
              <div className="absolute -right-14 -top-20 h-[380px] w-[380px] rounded-full bg-[#ddd6fe] dark:bg-violet-900/40" />
              <div className="absolute right-[18%] top-[45%] h-[150px] w-[150px] rounded-full bg-[#c4b5fd] dark:bg-violet-800/35" />
              <div className="absolute left-[12%] top-[25%] h-[220px] w-[220px] rotate-[14deg] rounded-[32px] bg-[#e4dcfd] dark:bg-violet-900/30" />
            </>
          )}
        </div>

        <div className="mx-auto max-w-[1120px] px-4 pb-7 sm:px-6">
          <div className="-mt-12 flex flex-wrap items-end justify-between gap-5 sm:-mt-[68px]">
            <div className="flex min-w-0 items-end gap-4 sm:gap-5">
              <div className="relative z-[1] flex h-24 w-24 flex-none items-center justify-center overflow-hidden rounded-[22px] border-4 border-white bg-[#f5f3ff] text-3xl font-bold text-violet-800 shadow-sm sm:h-[136px] sm:w-[136px] sm:rounded-[28px] sm:text-[44px] dark:border-neutral-900 dark:bg-violet-950/60 dark:text-violet-300">
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials
                )}
              </div>

              <div className="min-w-0 pb-1 sm:pb-1">
                <h1 className="text-[25px] font-bold leading-tight tracking-tight text-[#0a0a0a] sm:text-[32px] dark:text-neutral-100">
                  {name}
                </h1>

                {username && (
                  <p className="mt-1 text-[14px] text-[#5f5f5f] sm:text-[15px] dark:text-neutral-400">
                    @{username}
                  </p>
                )}
              </div>
            </div>

            <div className="w-full sm:w-auto">
              <ProfileActions
                profileId={id}
                profileName={name}
                username={username}
                isOwner={isOwner}
                isPreview={isPreview}
                activityIsPublic={activityIsPublic}
              />
            </div>
          </div>

          {profile.bio && (
            <p className="mt-5 max-w-[640px] text-[15px] leading-[1.65] text-[#404040] sm:text-base dark:text-neutral-300">
              {profile.bio}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-[#525252] sm:text-sm dark:text-neutral-400">
            {location && (
              <span className="inline-flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#737373] dark:text-neutral-400" />
                {location}
              </span>
            )}

            {website && (
              <a
                href={website.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 hover:text-violet-800 dark:hover:text-violet-300"
              >
                <Globe className="h-4 w-4 text-[#737373] dark:text-neutral-400" />
                {website.label}
              </a>
            )}

            {twitter && (
              <a
                href={twitter.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 hover:text-violet-800 dark:hover:text-violet-300"
              >
                <AtSign className="h-4 w-4 text-[#737373] dark:text-neutral-400" />
                {twitter.label}
              </a>
            )}

            <span className="inline-flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-[#737373] dark:text-neutral-400" />
              Member since {dateLabel(profile.created_at)}
            </span>
          </div>

          <div className="mt-6 grid max-w-[640px] grid-cols-3 gap-3">
            {isOwner ? (
              <>
                <Stat value={hostedEvents.length} label="Events hosted" />
                <Stat value={attendedEvents.length} label="Events attended" />
                <Stat value={joinedCampaigns.length} label="Campaigns joined" />
              </>
            ) : (
              <>
                <Stat value={hostedEvents.length} label="Events hosted" />
                <Stat value={upcomingCount} label="Upcoming" />
                <Stat value={createdCampaigns.length} label="Campaigns" />
              </>
            )}
          </div>
        </div>
      </section>

      <div className="mx-auto flex max-w-[1120px] flex-col items-start gap-8 px-4 pt-7 sm:px-6 lg:flex-row lg:gap-8">
        <div className="min-w-0 w-full flex-[999_1_560px]">
          <ProfileTabs
            key={id + ":" + (previewParam ?? "") + ":" + (tabParam ?? "")}
            isOwner={isOwner}
            profileName={name}
            defaultVisibility={profile.attendance_visibility ?? "public"}
            hostedEvents={hostedEvents}
            attendedEvents={attendedEvents}
            attendanceRecords={attendanceRecords}
            createdCampaigns={createdCampaigns}
            joinedCampaigns={joinedCampaigns}
            nowTimestamp={nowTimestamp}
            initialTab={
              tabParam === "hosted" ||
              tabParam === "attended" ||
              tabParam === "campaigns"
                ? tabParam
                : isOwner
                  ? "attended"
                  : "hosted"
            }
          />
        </div>

        <aside className="flex w-full flex-none flex-col gap-5 lg:max-w-[340px] lg:flex-1">
          {isOwner ? (
            <ProfilePrivacySettings
              profileId={id}
              defaultVisibility={profile.attendance_visibility ?? "public"}
            />
          ) : (
            <>
              <section className="rounded-[18px] border border-[#e5e5e5] bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
                <h2 className="text-[15px] font-semibold text-[#171717] dark:text-neutral-100">
                  Campaigns by {name.split(" ")[0]}
                </h2>

                <p className="mt-1 text-[13px] leading-5 text-[#5f5f5f] dark:text-neutral-400">
                  Make your own flyer for their events and share it.
                </p>

                {createdCampaigns.length > 0 ? (
                  <>
                    <div className="mt-4 space-y-3">
                      {createdCampaigns.slice(0, 3).map((campaign) => (
                        <Link
                          key={campaign.id}
                          href={`/campaign/${campaign.slug}`}
                          className="flex items-center gap-3 rounded-xl p-1 transition hover:bg-[#fafafa] dark:hover:bg-neutral-800"
                        >
                          <div className="h-12 w-10 flex-none overflow-hidden rounded-lg bg-[#ede9fe] dark:bg-violet-950/60">
                            {campaign.template_url && (
                              <img
                                src={campaign.template_url}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            )}
                          </div>

                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#171717] dark:text-neutral-100">
                              {campaign.title}
                            </p>
                            <p className="mt-1 text-xs text-[#737373] dark:text-neutral-400">
                              {campaign.generations ?? 0} creations
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>

                    <Link
                      href={`/profile/${id}?tab=campaigns#profile-campaigns`}
                      className="mt-3 inline-flex text-[13px] font-semibold text-violet-800 dark:text-violet-300"
                    >
                      See all {createdCampaigns.length} campaigns
                    </Link>
                  </>
                ) : (
                  <p className="mt-3 text-[13px] text-[#737373] dark:text-neutral-400">
                    No active campaigns yet.
                  </p>
                )}
              </section>

              <ProfileShareCard profileId={id} profileName={name} />
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function Stat({
  value,
  label,
}: {
  value: number | string;
  label: string;
}) {
  return (
    <div className="rounded-[14px] border border-[#e5e5e5] bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-900">
      <p className="text-[24px] font-bold leading-none tracking-tight text-[#0a0a0a] dark:text-neutral-100">
        {value}
      </p>
      <p className="mt-2 text-[13px] text-[#5f5f5f] dark:text-neutral-400">{label}</p>
    </div>
  );
}
