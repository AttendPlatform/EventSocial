"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Megaphone, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/hooks/use-toast";

type EventItem = {
  id: string;
  title: string;
  slug: string | null;
  cover_image: string | null;
  start_at: string | null;
  city: string | null;
  state: string | null;
  is_online: boolean | null;
  participant_count: number | null;
  participation_model: string;
};

type CampaignItem = {
  id: string;
  title: string;
  slug: string | null;
  description: string | null;
  generations: number | null;
  event_id: string | null;
  event_title: string | null;
  profile_visibility: string | null;
  template_url: string | null;
};

type AttendanceItem = {
  id: string | null;
  event_id: string | null;
  created_at?: string | null;
  status?: string | null;
  profile_visibility?: string | null;
};

type Props = {
  isOwner: boolean;
  profileName: string;
  defaultVisibility: string;
  hostedEvents: EventItem[];
  attendedEvents: EventItem[];
  attendanceRecords: AttendanceItem[];
  createdCampaigns: CampaignItem[];
  joinedCampaigns: CampaignItem[];
  initialTab?: "hosted" | "attended" | "campaigns";
  nowTimestamp?: number;
};

function dateParts(value: string | null) {
  if (!value) return { day: "--", month: "TBA", detail: "Date to be announced" };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return { day: "--", month: "TBA", detail: "Date to be announced" };
  }
  return {
    day: new Intl.DateTimeFormat("en", { day: "2-digit" }).format(date),
    month: new Intl.DateTimeFormat("en", { month: "short" }).format(date).toUpperCase(),
    detail: new Intl.DateTimeFormat("en-NG", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }).format(date),
  };
}

function EventCard({ event }: { event: EventItem }) {
  const date = dateParts(event.start_at);
  const location = event.is_online ? "Online" : [event.city, event.state].filter(Boolean).join(", ");
  return (
    <Link
      href={`/events/${event.id}`}
      className="group block overflow-hidden rounded-[18px] border border-[#e5e5e5] bg-white transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/5 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:shadow-black/30"
    >
      <div className="relative aspect-video overflow-hidden bg-[#ede9fe] dark:bg-violet-950/60">
        {event.cover_image ? (
          <img
            src={event.cover_image}
            alt=""
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="absolute inset-0 overflow-hidden">
            <div className="absolute -right-8 -top-8 h-40 w-40 rounded-full bg-[#c4b5fd] dark:bg-violet-800/35" />
            <div className="absolute -bottom-10 left-6 h-32 w-32 rotate-12 rounded-3xl bg-[#ddd6fe] dark:bg-violet-900/40" />
            <div className="absolute left-3 top-3 rounded-lg bg-white px-3 py-1.5 text-center leading-none dark:bg-neutral-900/95">
              <div className="text-[10px] font-bold tracking-wider text-violet-800 dark:text-violet-300">{date.month}</div>
              <div className="mt-1 text-lg font-bold text-neutral-900 dark:text-neutral-100">{date.day}</div>
            </div>
          </div>
        )}
      </div>
      <div className="p-4">
        <h3 className="text-[16px] font-semibold leading-5 text-[#171717] group-hover:text-violet-800 dark:text-neutral-100 dark:group-hover:text-violet-300">
          {event.title}
        </h3>
        <p className="mt-2 text-[13px] text-[#5f5f5f] dark:text-neutral-400">{date.detail}</p>
        {location && <p className="mt-1 text-[13px] text-[#5f5f5f] dark:text-neutral-400">{location}</p>}
        <div className="mt-3 flex items-center justify-between gap-3 text-xs text-[#737373] dark:text-neutral-400">
          <span>{event.participant_count ?? 0} going</span>
          <span className="rounded-full bg-[#f5f3ff] px-2.5 py-1 font-medium text-violet-800 dark:bg-violet-500/15 dark:text-violet-300">
            {event.participation_model === "free"
              ? "Free"
              : event.participation_model === "paid"
                ? "Ticketed"
                : event.participation_model === "external"
                  ? "External"
                  : "Registration"}
          </span>
        </div>
      </div>
    </Link>
  );
}

function CampaignCard({ campaign }: { campaign: CampaignItem }) {
  return (
    <Link
      href={campaign.slug ? `/campaign/${campaign.slug}` : "/discover"}
      className="group flex min-w-0 items-center gap-3 rounded-2xl border border-[#e5e5e5] bg-white p-3 transition hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900"
    >
      <div className="h-16 w-12 flex-none overflow-hidden rounded-lg bg-[#ede9fe] dark:bg-violet-950/60">
        {campaign.template_url ? (
          <img src={campaign.template_url} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-violet-500 dark:text-violet-400">
            <Megaphone className="h-5 w-5" />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-[#171717] group-hover:text-violet-800 dark:text-neutral-100 dark:group-hover:text-violet-300">
          {campaign.title}
        </p>
        {campaign.event_title && (
          <p className="mt-1 truncate text-xs text-[#737373] dark:text-neutral-400">For: {campaign.event_title}</p>
        )}
        <p className="mt-1 text-xs text-[#8a8a8a] dark:text-neutral-500">{campaign.generations ?? 0} creations</p>
      </div>
    </Link>
  );
}

function VisibilitySelect({
  value,
  defaultVisibility,
  label,
  disabled = false,
  onChange,
}: {
  value: string | null;
  defaultVisibility: string;
  label: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const effective = value ?? defaultVisibility;
  const defaultLabel =
    defaultVisibility === "connections"
      ? "Connections"
      : defaultVisibility === "private"
        ? "Only me"
        : "Public";

  return (
    <label
      className={
        "inline-flex shrink-0 items-center gap-2 rounded-[10px] border border-[#d4d4d4] bg-white px-3 py-2 text-sm font-semibold text-[#262626] dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200" +
        (disabled ? " opacity-60" : "")
      }
    >
      {effective === "public" ? (
        <Eye className="h-4 w-4" />
      ) : effective === "connections" ? (
        <Users className="h-4 w-4" />
      ) : (
        <EyeOff className="h-4 w-4" />
      )}
      <span className="sr-only">{label}</span>
      <select
        aria-label={label}
        value={value ?? "default"}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="max-w-[118px] bg-transparent text-sm outline-none disabled:cursor-not-allowed dark:bg-neutral-900 dark:text-neutral-100"
      >
        <option value="default">Default ({defaultLabel})</option>
        <option value="public">Public</option>
        <option value="connections">Connections</option>
        <option value="private">Only me</option>
      </select>
    </label>
  );
}

export function ProfileTabs(props: Props) {
  const {
    isOwner,
    profileName,
    defaultVisibility,
    hostedEvents,
    attendedEvents,
    attendanceRecords,
    createdCampaigns,
    joinedCampaigns,
    initialTab,
    nowTimestamp,
  } = props;

  const router = useRouter();
  const supabase = createClient();
  const [fallbackNow] = useState(() => Date.now());
  const referenceNow = nowTimestamp ?? fallbackNow;
  const [activeTab, setActiveTab] = useState<"hosted" | "attended" | "campaigns">(
    initialTab ?? (isOwner ? "attended" : "hosted")
  );
  const [savingId, setSavingId] = useState<string | null>(null);
  const [showAllPast, setShowAllPast] = useState(false);
  const [attendanceOverrides, setAttendanceOverrides] = useState<Record<string, string | null>>({});
  const [campaignOverrides, setCampaignOverrides] = useState<Record<string, string | null>>({});

  const attendanceByEvent = new Map(
    attendanceRecords
      .filter((record): record is AttendanceItem & { event_id: string } => Boolean(record.event_id))
      .map((record) => [record.event_id, record] as const)
  );

  const getEventVisibility = (eventId: string) =>
    Object.prototype.hasOwnProperty.call(attendanceOverrides, eventId)
      ? attendanceOverrides[eventId]
      : (attendanceByEvent.get(eventId)?.profile_visibility ?? null);

  const getCampaignVisibility = (campaign: CampaignItem) =>
    Object.prototype.hasOwnProperty.call(campaignOverrides, campaign.id)
      ? campaignOverrides[campaign.id]
      : campaign.profile_visibility;

  const visibleAttended = attendedEvents.filter((event) => {
    const override = getEventVisibility(event.id);
    return (override ?? defaultVisibility) === "public";
  }).length;

  const isUpcoming = (event: EventItem) =>
    !event.start_at || new Date(event.start_at).getTime() >= referenceNow;
  const upcoming = hostedEvents.filter(isUpcoming);
  const past = hostedEvents
    .filter((event) => !isUpcoming(event))
    .sort((a, b) => new Date(b.start_at ?? 0).getTime() - new Date(a.start_at ?? 0).getTime());

  const tabs = isOwner
    ? [
        { id: "hosted" as const, label: "Hosted", count: hostedEvents.length },
        { id: "attended" as const, label: "Attended", count: attendedEvents.length },
        { id: "campaigns" as const, label: "Campaigns joined", count: joinedCampaigns.length },
      ]
    : [
        { id: "hosted" as const, label: "Hosted", count: hostedEvents.length },
        { id: "attended" as const, label: "Attended", count: attendedEvents.length },
        {
          id: "campaigns" as const,
          label: "Campaigns",
          count: createdCampaigns.length + joinedCampaigns.length,
        },
      ];

  const updateEventVisibility = async (eventId: string, next: string) => {
    const nextValue = next === "default" ? null : next;
    const previousValue = getEventVisibility(eventId);
    setAttendanceOverrides((prev) => ({ ...prev, [eventId]: nextValue }));
    setSavingId(eventId);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setSavingId(null);
      setAttendanceOverrides((prev) => ({ ...prev, [eventId]: previousValue }));
      toast.error("Sign in to update event visibility");
      return;
    }
    const { data, error } = await supabase
      .from("event_participants")
      .update({ profile_visibility: nextValue })
      .eq("user_id", user.id)
      .eq("event_id", eventId)
      .select("id")
      .maybeSingle();
    setSavingId(null);
    if (error || !data) {
      setAttendanceOverrides((prev) => ({ ...prev, [eventId]: previousValue }));
      toast.error(error?.message ?? "No attendance record was updated");
      return;
    }
    toast.success("Event visibility saved");
    router.refresh();
  };

  const updateCampaignVisibility = async (campaign: CampaignItem, next: string) => {
    const nextValue = next === "default" ? null : next;
    const previousValue = getCampaignVisibility(campaign);
    setCampaignOverrides((prev) => ({ ...prev, [campaign.id]: nextValue }));
    setSavingId(campaign.id);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setSavingId(null);
      setCampaignOverrides((prev) => ({ ...prev, [campaign.id]: previousValue }));
      toast.error("Sign in to update campaign visibility");
      return;
    }
    const { data, error } = await supabase
      .from("campaigns")
      .update({ profile_visibility: nextValue })
      .eq("id", campaign.id)
      .eq("creator_id", user.id)
      .select("id")
      .maybeSingle();
    setSavingId(null);
    if (error || !data) {
      setCampaignOverrides((prev) => ({ ...prev, [campaign.id]: previousValue }));
      toast.error(error?.message ?? "No campaign was updated");
      return;
    }
    toast.success("Campaign visibility saved");
    router.refresh();
  };

  return (
    <div>
      <div role="tablist" aria-label="Profile activity" className="flex gap-1 overflow-x-auto border-b border-[#e5e5e5] dark:border-neutral-800">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={
              "relative shrink-0 px-3.5 py-3 text-[15px] " +
              (activeTab === tab.id
                ? "font-semibold text-[#0a0a0a] dark:text-neutral-100"
                : "font-medium text-[#5f5f5f] hover:text-[#171717] dark:text-neutral-400 dark:hover:text-neutral-200")
            }
          >
            {tab.label}{" "}
            <span className={activeTab === tab.id ? "font-medium text-[#5f5f5f] dark:text-neutral-400" : "font-medium"}>
              {tab.count}
            </span>
            {activeTab === tab.id && <span className="absolute inset-x-3 bottom-0 h-0.5 bg-violet-700 dark:bg-violet-500" />}
          </button>
        ))}
      </div>

      {activeTab === "hosted" && (
        <div className="mt-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-tight text-[#171717] dark:text-neutral-100">Upcoming events</h2>
            <span className="text-[13px] text-[#737373] dark:text-neutral-400">{upcoming.length}</span>
          </div>
          {isOwner && (
            <p className="mb-4 rounded-xl bg-[#f5f3ff] px-4 py-3 text-sm text-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
              Events you host are always public.
            </p>
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            {upcoming.slice(0, 6).map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
          {!upcoming.length && (
            <p className="rounded-2xl border border-dashed border-[#d4d4d4] bg-white p-6 text-sm text-[#737373] dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
              No upcoming hosted events.
            </p>
          )}
          {!!past.length && (
            <section className="mt-10">
              <h2 className="text-lg font-semibold tracking-tight text-[#171717] dark:text-neutral-100">Past events</h2>
              <div className="mt-4 divide-y divide-[#f0f0f0] rounded-[18px] border border-[#e5e5e5] bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
                {past.slice(0, showAllPast ? past.length : 5).map((event) => (
                  <Link
                    key={event.id}
                    href={`/events/${event.id}`}
                    className="flex items-center gap-4 px-4 py-3.5 hover:bg-[#fafafa] dark:hover:bg-neutral-800/70"
                  >
                    <div className="h-12 w-12 flex-none overflow-hidden rounded-xl bg-[#f5f3ff] dark:bg-violet-950/60">
                      {event.cover_image && (
                        <img src={event.cover_image} alt="" className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#171717] dark:text-neutral-100">{event.title}</p>
                      <p className="mt-1 text-xs text-[#737373] dark:text-neutral-400">
                        {dateParts(event.start_at).detail} · {event.city || event.state || "Location not set"}
                      </p>
                    </div>
                    <span className="text-xs text-[#737373] dark:text-neutral-400">{event.participant_count ?? 0} attended</span>
                  </Link>
                ))}
              </div>
              {past.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllPast((value) => !value)}
                  className="mt-3 text-sm font-semibold text-violet-700 dark:text-violet-300"
                >
                  {showAllPast ? "Show fewer past events" : `View all ${past.length} past events`}
                </button>
              )}
            </section>
          )}
        </div>
      )}

      {activeTab === "attended" &&
        (isOwner ? (
          <section className="mt-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-[#171717] dark:text-neutral-100">Events you attended</h2>
                <p className="mt-1 max-w-xl text-sm leading-6 text-[#5f5f5f] dark:text-neutral-400">
                  Choose who can see each one on your profile. Events you host are always public.
                </p>
              </div>
              <span className="pt-1 text-[13px] text-[#5f5f5f] dark:text-neutral-400">
                {visibleAttended} of {attendedEvents.length} visible to visitors
              </span>
            </div>
            <div className="mt-4 overflow-hidden rounded-[18px] border border-[#e5e5e5] bg-white dark:border-neutral-800 dark:bg-neutral-900">
              {attendedEvents.map((event, index) => (
                <div
                  key={event.id}
                  className={
                    "flex items-center gap-4 px-4 py-3.5 " +
                    (index < attendedEvents.length - 1 ? "border-b border-[#f0f0f0] dark:border-neutral-800" : "")
                  }
                >
                  <Link href={`/events/${event.id}`} className="flex min-w-0 flex-1 items-center gap-4 group">
                    <div className="h-14 w-14 flex-none overflow-hidden rounded-xl bg-[#f5f3ff] dark:bg-violet-950/60">
                      {event.cover_image && (
                        <img src={event.cover_image} alt="" className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-semibold text-[#171717] group-hover:text-violet-800 dark:text-neutral-100 dark:group-hover:text-violet-300">
                        {event.title}
                      </p>
                      <p className="mt-1 text-[13px] text-[#5f5f5f] dark:text-neutral-400">
                        {dateParts(event.start_at).detail} · {event.city || event.state || "Location not set"}
                      </p>
                    </div>
                  </Link>
                  <VisibilitySelect
                    value={getEventVisibility(event.id)}
                    defaultVisibility={defaultVisibility}
                    label={"Visibility for " + event.title}
                    disabled={savingId === event.id}
                    onChange={(value) => updateEventVisibility(event.id, value)}
                  />
                </div>
              ))}
              {!attendedEvents.length && (
                <p className="p-6 text-sm text-[#737373] dark:text-neutral-400">Events you attend will appear here.</p>
              )}
            </div>
            {savingId && <p className="mt-2 text-xs text-[#737373] dark:text-neutral-400">Saving visibility...</p>}
          </section>
        ) : (
          <div className="mt-6">
            <h2 className="mb-4 text-lg font-semibold tracking-tight text-[#171717] dark:text-neutral-100">Events attended</h2>
            {attendedEvents.length ? (
              <div className="grid gap-5 sm:grid-cols-2">
                {attendedEvents.map((event) => (
                  <EventCard key={event.id} event={event} />
                ))}
              </div>
            ) : (
              <p className="rounded-2xl border border-dashed border-[#d4d4d4] bg-white p-6 text-sm text-[#737373] dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                No public attended events to show.
              </p>
            )}
          </div>
        ))}

      {activeTab === "campaigns" &&
        (isOwner ? (
          <section className="mt-5">
            <h2 className="text-lg font-semibold tracking-tight text-[#171717] dark:text-neutral-100">Campaigns you joined</h2>
            <p className="mt-1 max-w-xl text-sm leading-6 text-[#5f5f5f] dark:text-neutral-400">
              Flyers you made for other people&apos;s events. Campaigns you created stay public.
            </p>
            <div className="mt-4 overflow-hidden rounded-[18px] border border-[#e5e5e5] bg-white dark:border-neutral-800 dark:bg-neutral-900">
              {joinedCampaigns.map((campaign, index) => (
                <div
                  key={campaign.id}
                  className={
                    "flex items-center gap-4 px-4 py-3.5 " +
                    (index < joinedCampaigns.length - 1 ? "border-b border-[#f0f0f0] dark:border-neutral-800" : "")
                  }
                >
                  <Link
                    href={campaign.slug ? `/campaign/${campaign.slug}` : "/discover"}
                    className="flex min-w-0 flex-1 items-center gap-4 group"
                  >
                    <div className="h-14 w-11 flex-none overflow-hidden rounded-lg bg-[#ede9fe] dark:bg-violet-950/60">
                      {campaign.template_url && (
                        <img src={campaign.template_url} alt="" className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-semibold text-[#171717] group-hover:text-violet-800 dark:text-neutral-100 dark:group-hover:text-violet-300">
                        {campaign.title}
                      </p>
                      <p className="mt-1 text-[13px] text-[#5f5f5f] dark:text-neutral-400">
                        For: {campaign.event_title || "Event"}
                      </p>
                    </div>
                  </Link>
                  <VisibilitySelect
                    value={getCampaignVisibility(campaign)}
                    defaultVisibility={defaultVisibility}
                    label={"Visibility for " + campaign.title}
                    disabled={savingId === campaign.id}
                    onChange={(value) => updateCampaignVisibility(campaign, value)}
                  />
                </div>
              ))}
              {!joinedCampaigns.length && (
                <p className="p-6 text-sm text-[#737373] dark:text-neutral-400">
                  Campaigns you create for other people&apos;s events will appear here.
                </p>
              )}
            </div>
            {savingId && <p className="mt-2 text-xs text-[#737373] dark:text-neutral-400">Saving visibility...</p>}
          </section>
        ) : (
          <div id="profile-campaigns" className="mt-6 space-y-8">
            <h2 className="text-lg font-semibold tracking-tight text-[#171717] dark:text-neutral-100">Campaigns</h2>
            {!!createdCampaigns.length && (
              <section>
                <h3 className="mb-3 text-base font-semibold text-[#171717] dark:text-neutral-100">
                  Campaigns by {profileName.split(" ")[0]}
                </h3>
                <p className="mb-4 text-sm text-[#5f5f5f] dark:text-neutral-400">
                  Make your own flyer for their events and share it.
                </p>
                <div className="space-y-3">
                  {createdCampaigns.map((campaign) => (
                    <CampaignCard key={campaign.id} campaign={campaign} />
                  ))}
                </div>
              </section>
            )}
            {!!joinedCampaigns.length && (
              <section>
                <h3 className="mb-3 text-base font-semibold text-[#171717] dark:text-neutral-100">Campaigns joined</h3>
                <div className="space-y-3">
                  {joinedCampaigns.map((campaign) => (
                    <CampaignCard key={campaign.id} campaign={campaign} />
                  ))}
                </div>
              </section>
            )}
            {!createdCampaigns.length && !joinedCampaigns.length && (
              <p className="rounded-2xl border border-dashed border-[#d4d4d4] bg-white p-6 text-sm text-[#737373] dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                No public campaigns to show.
              </p>
            )}
          </div>
        ))}
    </div>
  );
}
