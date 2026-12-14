"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Copy, Download, Flag, MoreHorizontal, QrCode, ShieldBan, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/hooks/use-toast";
import { ProfileShareButton } from "./profile-share-button";

type DeliveryMode = "highlights" | "prioritized";
type Preferences = {
  new_events: boolean;
  campaigns_joined: boolean;
  events_attended: boolean;
  delivery_mode: DeliveryMode;
  is_enabled: boolean;
};
type Props = {
  profileId: string;
  profileName: string;
  username: string | null;
  isOwner: boolean;
  isPreview?: boolean;
  activityIsPublic: boolean;
};

const DEFAULT_PREFERENCES: Preferences = {
  new_events: true,
  campaigns_joined: true,
  events_attended: false,
  delivery_mode: "prioritized",
  is_enabled: true,
};

function Toggle({
  title,
  description,
  checked,
  onChange,
  disabled = false,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 border-b border-[#f0f0f0] py-3 last:border-0 dark:border-neutral-800">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-[#171717] dark:text-neutral-100">{title}</p>
        <p className="mt-0.5 text-xs leading-5 text-[#5f5f5f] dark:text-neutral-400">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={
          "relative h-7 w-11 flex-none rounded-full transition " +
          (checked ? "bg-violet-700" : "bg-[#a3a3a3] dark:bg-neutral-700") +
          (disabled ? " opacity-40" : "")
        }
      >
        <span
          className={
            "absolute top-[3px] h-[22px] w-[22px] rounded-full bg-white transition " +
            (checked ? "left-[19px]" : "left-[3px]")
          }
        />
      </button>
    </div>
  );
}

export function ProfileActions({
  profileId,
  profileName,
  username,
  isOwner,
  isPreview = false,
  activityIsPublic,
}: Props) {
  const router = useRouter();
  const supabase = createClient();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<"notify" | "qr" | "report" | "block" | null>(null);
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [subscribed, setSubscribed] = useState(false);
  const [loading, setLoading] = useState(!isOwner && !isPreview);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("Inappropriate content");
  const [details, setDetails] = useState("");

  useEffect(() => {
    if (isOwner || isPreview) return;
    let active = true;
    const load = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        if (active) setLoading(false);
        return;
      }
      const { data } = await supabase
        .from("profile_notification_subscriptions")
        .select("new_events,campaigns_joined,events_attended,delivery_mode,is_enabled")
        .eq("subscriber_id", user.id)
        .eq("profile_id", profileId)
        .maybeSingle();
      if (active) {
        if (data) {
          setPreferences({
            new_events: data.new_events,
            campaigns_joined: data.campaigns_joined,
            events_attended: data.events_attended,
            delivery_mode: data.delivery_mode === "highlights" ? "highlights" : "prioritized",
            is_enabled: data.is_enabled,
          });
          setSubscribed(Boolean(data.is_enabled));
        }
        setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [profileId, supabase, isOwner, isPreview]);

  useEffect(() => {
    if (!menuOpen && !dialog) return;

    const handleMouseDown = (event: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (dialog) setDialog(null);
      if (menuOpen) setMenuOpen(false);
    };

    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen, dialog]);

  const profileUrl = () => `${window.location.origin}/profile/${profileId}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(profileUrl());
      toast.success("Profile link copied");
      setMenuOpen(false);
    } catch {
      toast.error("Could not copy the profile link");
    }
  };

  const savePreferences = async (next: Preferences) => {
    if (
      next.is_enabled &&
      !next.new_events &&
      (!activityIsPublic || (!next.campaigns_joined && !next.events_attended))
    ) {
      toast.error("Select at least one update type before enabling notifications");
      return;
    }

    setBusy(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setBusy(false);
      toast.error("Sign in to receive profile updates");
      router.push("/login");
      return;
    }
    const { error } = await supabase.from("profile_notification_subscriptions").upsert(
      {
        subscriber_id: user.id,
        profile_id: profileId,
        ...next,
      },
      { onConflict: "subscriber_id,profile_id" }
    );
    setBusy(false);
    if (error) {
      toast.error("Could not save notification preferences");
      return;
    }
    setPreferences(next);
    setSubscribed(next.is_enabled);
    toast.success(next.is_enabled ? "Profile updates enabled" : "Profile updates turned off");
    if (!next.is_enabled) setDialog(null);
  };

  const submitReport = async () => {
    setBusy(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setBusy(false);
      toast.error("Sign in to report this profile");
      router.push("/login");
      return;
    }
    const { error } = await supabase.from("reports").insert({
      reporter_id: user.id,
      profile_id: profileId,
      reason,
      description: details.trim() || null,
    });
    setBusy(false);
    if (error) {
      toast.error("Could not submit your report");
      return;
    }
    toast.success("Report submitted. Thank you for helping keep EventSocial safe.");
    setDialog(null);
    setDetails("");
  };

  const blockProfile = async () => {
    setBusy(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setBusy(false);
      toast.error("Sign in to block this profile");
      router.push("/login");
      return;
    }
    const { error } = await supabase
      .from("profile_blocks")
      .upsert(
        { blocker_id: user.id, blocked_profile_id: profileId },
        { onConflict: "blocker_id,blocked_profile_id", ignoreDuplicates: true }
      );
    if (!error) {
      await supabase
        .from("profile_notification_subscriptions")
        .delete()
        .eq("subscriber_id", user.id)
        .eq("profile_id", profileId);
    }
    setBusy(false);
    if (error) {
      toast.error("Could not block this profile");
      return;
    }
    toast.success("Profile blocked");
    setDialog(null);
    router.push("/discover");
    router.refresh();
  };

  const qrUrl = () =>
    "https://api.qrserver.com/v1/create-qr-code/?size=240x240&format=png&data=" +
    encodeURIComponent(profileUrl());
  const downloadQr = () => {
    window.open(qrUrl() + "&download=1", "_blank", "noopener,noreferrer");
    setMenuOpen(false);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {!isOwner && !isPreview && (
          <button
            type="button"
            disabled={loading}
            onClick={() => setDialog("notify")}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#d4d4d4] bg-white px-4 text-sm font-semibold text-[#171717] transition hover:bg-[#fafafa] disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
          >
            <Bell className="h-4 w-4" />
            {loading ? "Loading..." : subscribed ? "Notifications on" : "Notify me"}
          </button>
        )}
        {isOwner && (
          <Link
            href="/profile/edit"
            className="inline-flex h-11 items-center rounded-xl border border-[#d4d4d4] bg-white px-4 text-sm font-semibold text-[#171717] hover:bg-[#fafafa] dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
          >
            Edit profile
          </Link>
        )}
        <ProfileShareButton name={profileName} profileId={profileId} />
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-label="More options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#d4d4d4] bg-white text-[#171717] hover:bg-[#fafafa] dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
          >
            <MoreHorizontal className="h-5 w-5" />
          </button>
          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-12 z-30 w-60 rounded-[14px] border border-[#e5e5e5] bg-white p-1.5 shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
            >
              {isPreview && (
                <Link
                  role="menuitem"
                  href={`/profile/${profileId}`}
                  onClick={() => setMenuOpen(false)}
                  className="flex h-11 items-center gap-3 rounded-[10px] px-3 text-sm text-[#171717] hover:bg-[#fafafa] dark:text-neutral-100 dark:hover:bg-neutral-800"
                >
                  Return to owner view
                </Link>
              )}
              {isOwner && (
                <>
                  <Link
                    role="menuitem"
                    href={`/profile/${profileId}?preview=1`}
                    onClick={() => setMenuOpen(false)}
                    className="flex h-11 items-center gap-3 rounded-[10px] px-3 text-sm text-[#171717] hover:bg-[#fafafa] dark:text-neutral-100 dark:hover:bg-neutral-800"
                  >
                    Preview as visitor
                  </Link>
                  <a
                    role="menuitem"
                    href="#privacy-settings"
                    onClick={() => setMenuOpen(false)}
                    className="flex h-11 items-center gap-3 rounded-[10px] px-3 text-sm text-[#171717] hover:bg-[#fafafa] dark:text-neutral-100 dark:hover:bg-neutral-800"
                  >
                    Privacy settings
                  </a>
                </>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={copyLink}
                className="flex h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left text-sm text-[#171717] hover:bg-[#fafafa] dark:text-neutral-100 dark:hover:bg-neutral-800"
              >
                <Copy className="h-4 w-4 text-[#737373] dark:text-neutral-400" />
                Copy link
              </button>
              {isOwner ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={downloadQr}
                  className="flex h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left text-sm text-[#171717] hover:bg-[#fafafa] dark:text-neutral-100 dark:hover:bg-neutral-800"
                >
                  <Download className="h-4 w-4 text-[#737373] dark:text-neutral-400" />
                  Download QR code
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setDialog("qr");
                      setMenuOpen(false);
                    }}
                    className="flex h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left text-sm text-[#171717] hover:bg-[#fafafa] dark:text-neutral-100 dark:hover:bg-neutral-800"
                  >
                    <QrCode className="h-4 w-4 text-[#737373] dark:text-neutral-400" />
                    Show QR code
                  </button>
                  <Link
                    role="menuitem"
                    href="/settings/notifications"
                    onClick={() => setMenuOpen(false)}
                    className="flex h-11 items-center gap-3 rounded-[10px] px-3 text-sm text-[#171717] hover:bg-[#fafafa] dark:text-neutral-100 dark:hover:bg-neutral-800"
                  >
                    <Bell className="h-4 w-4 text-[#737373] dark:text-neutral-400" />
                    Notification settings
                  </Link>
                  {!isPreview && (
                    <>
                      <div className="my-1 border-t border-[#f0f0f0] dark:border-neutral-800" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setDialog("block");
                          setMenuOpen(false);
                        }}
                        className="flex h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left text-sm text-[#171717] hover:bg-[#fafafa] dark:text-neutral-100 dark:hover:bg-neutral-800"
                      >
                        <ShieldBan className="h-4 w-4 text-[#737373] dark:text-neutral-400" />
                        Block {username ? "@" + username : "profile"}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setDialog("report");
                          setMenuOpen(false);
                        }}
                        className="flex h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left text-sm font-semibold text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <Flag className="h-4 w-4" />
                        Report profile
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {dialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 dark:bg-black/60"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDialog(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-dialog-title"
            className="w-full max-w-[420px] rounded-[18px] border border-[#e5e5e5] bg-white p-5 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="profile-dialog-title" className="text-[17px] font-semibold tracking-tight text-[#171717] dark:text-neutral-100">
                  {dialog === "notify"
                    ? "Updates from " + profileName
                    : dialog === "qr"
                      ? "Share profile QR"
                      : dialog === "report"
                        ? "Report profile"
                        : "Block this profile?"}
                </h2>
                {dialog === "notify" && (
                  <p className="mt-1 text-[13px] leading-5 text-[#5f5f5f] dark:text-neutral-400">
                    Choose what you hear about and how often.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDialog(null)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-[#737373] hover:bg-[#f5f5f5] dark:text-neutral-400 dark:hover:bg-neutral-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {dialog === "notify" && (
              <div className="mt-4">
                <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5f5f5f] dark:text-neutral-400">
                  What to get updates about
                </div>
                <div className="mt-1">
                  <Toggle
                    title="New events they host"
                    description="Date, venue and ticket changes included"
                    checked={preferences.new_events}
                    onChange={(value) => setPreferences((current) => ({ ...current, new_events: value }))}
                    disabled={busy}
                  />
                  {activityIsPublic ? (
                    <>
                      <Toggle
                        title="Campaigns they join"
                        description="When they make a flyer for an event"
                        checked={preferences.campaigns_joined}
                        onChange={(value) =>
                          setPreferences((current) => ({ ...current, campaigns_joined: value }))
                        }
                        disabled={busy}
                      />
                      <Toggle
                        title="Events they attend"
                        description="When they RSVP to a public event"
                        checked={preferences.events_attended}
                        onChange={(value) =>
                          setPreferences((current) => ({ ...current, events_attended: value }))
                        }
                        disabled={busy}
                      />
                    </>
                  ) : (
                    <p className="my-3 rounded-xl bg-[#f5f5f5] p-3 text-xs leading-5 text-[#5f5f5f] dark:bg-neutral-800 dark:text-neutral-300">
                      {profileName} keeps the events they attend and campaigns they join private, so
                      only hosted events are available.
                    </p>
                  )}
                </div>
                <div className="mt-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5f5f5f] dark:text-neutral-400">
                  How often
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={preferences.delivery_mode === "highlights"}
                    onClick={() =>
                      setPreferences((current) => ({ ...current, delivery_mode: "highlights" }))
                    }
                    className={
                      "min-h-16 rounded-xl border px-3 py-2 text-left " +
                      (preferences.delivery_mode === "highlights"
                        ? "border-violet-700 bg-[#f5f3ff] dark:border-violet-500 dark:bg-violet-500/15"
                        : "border-[#d4d4d4] bg-white dark:border-neutral-700 dark:bg-neutral-900")
                    }
                  >
                    <span className="block text-sm font-semibold text-[#171717] dark:text-neutral-100">Highlights</span>
                    <span className="mt-1 block text-xs leading-4 text-[#5f5f5f] dark:text-neutral-400">A daily summary</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={preferences.delivery_mode === "prioritized"}
                    onClick={() =>
                      setPreferences((current) => ({ ...current, delivery_mode: "prioritized" }))
                    }
                    className={
                      "min-h-16 rounded-xl border px-3 py-2 text-left " +
                      (preferences.delivery_mode === "prioritized"
                        ? "border-violet-700 bg-[#f5f3ff] dark:border-violet-500 dark:bg-violet-500/15"
                        : "border-[#d4d4d4] bg-white dark:border-neutral-700 dark:bg-neutral-900")
                    }
                  >
                    <span className="block text-sm font-semibold text-[#171717] dark:text-neutral-100">Prioritized</span>
                    <span className="mt-1 block text-xs leading-4 text-[#5f5f5f] dark:text-neutral-400">As it happens</span>
                  </button>
                </div>
                <p className="mt-2 text-xs leading-5 text-[#5f5f5f] dark:text-neutral-400">
                  Prioritized updates still follow your quiet hours and daily limits.
                </p>
                <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#f0f0f0] pt-3 dark:border-neutral-800">
                  <Link href="/settings/notifications" className="text-[13px] font-semibold text-violet-800 dark:text-violet-300">
                    Notification settings
                  </Link>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => savePreferences({ ...preferences, is_enabled: false })}
                      disabled={busy || !subscribed}
                      className="h-10 rounded-[10px] border border-[#d4d4d4] px-3 text-[13px] font-semibold text-[#171717] disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-100"
                    >
                      Turn off
                    </button>
                    <button
                      type="button"
                      onClick={() => savePreferences({ ...preferences, is_enabled: true })}
                      disabled={busy}
                      className="h-10 rounded-[10px] bg-violet-700 px-4 text-[13px] font-semibold text-white disabled:opacity-50"
                    >
                      {busy ? "Saving..." : subscribed ? "Save" : "Notify me"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {dialog === "qr" && (
              <div className="mt-5 flex flex-col items-center">
                <div className="rounded-xl border border-[#e5e5e5] bg-white p-2 dark:border-neutral-700 dark:bg-white">
                  <img
                    alt={`QR code for ${profileName}'s profile`}
                    width="220"
                    height="220"
                    src={qrUrl()}
                  />
                </div>
                <p className="mt-3 text-sm text-[#5f5f5f] dark:text-neutral-400">
                  Scan to open this profile, or copy the link.
                </p>
                <button
                  type="button"
                  onClick={copyLink}
                  className="mt-3 text-sm font-semibold text-violet-800 dark:text-violet-300"
                >
                  Copy link
                </button>
              </div>
            )}
            {dialog === "report" && (
              <div className="mt-5 space-y-3">
                <label className="block text-sm font-medium text-[#404040] dark:text-neutral-300">
                  What&apos;s the issue?
                  <select
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    className="mt-2 h-11 w-full rounded-xl border border-[#d4d4d4] bg-white px-3 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                  >
                    <option>Inappropriate content</option>
                    <option>Impersonation</option>
                    <option>Harassment or bullying</option>
                    <option>Spam</option>
                    <option>Other</option>
                  </select>
                </label>
                <label className="block text-sm font-medium text-[#404040] dark:text-neutral-300">
                  Additional details (optional)
                  <textarea
                    value={details}
                    onChange={(event) => setDetails(event.target.value)}
                    rows={3}
                    maxLength={1000}
                    className="mt-2 w-full rounded-xl border border-[#d4d4d4] bg-white p-3 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                    placeholder="Tell us a little more..."
                  />
                </label>
                <button
                  type="button"
                  onClick={submitReport}
                  disabled={busy}
                  className="h-11 w-full rounded-xl bg-violet-700 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {busy ? "Submitting..." : "Submit report"}
                </button>
              </div>
            )}
            {dialog === "block" && (
              <div className="mt-5">
                <p className="text-sm leading-6 text-[#5f5f5f] dark:text-neutral-400">
                  This profile will be hidden from your profile visits. {profileName} won&apos;t be
                  notified that you blocked them.
                </p>
                <button
                  type="button"
                  onClick={blockProfile}
                  disabled={busy}
                  className="mt-5 h-11 w-full rounded-xl bg-[#171717] text-sm font-semibold text-white disabled:opacity-50 dark:bg-red-600 dark:hover:bg-red-700"
                >
                  {busy ? "Blocking..." : "Block profile"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
