"use client";

import { useSyncExternalStore } from "react";
import { Copy } from "lucide-react";
import { toast } from "@/hooks/use-toast";

const emptySubscribe = () => () => {};

export function ProfileShareCard({
  profileId,
  profileName,
}: {
  profileId: string;
  profileName: string;
}) {
  const origin = useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => ""
  );
  const profileUrl = origin ? `${origin}/profile/${profileId}` : "";
  const qrUrl = profileUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=96x96&data=${encodeURIComponent(profileUrl)}`
    : "";

  const copy = async () => {
    const url = profileUrl || `${window.location.origin}/profile/${profileId}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Profile link copied");
    } catch {
      toast.error("Could not copy the profile link");
    }
  };

  return (
    <section className="rounded-[18px] border border-[#e5e5e5] bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
      <h2 className="text-[15px] font-semibold text-[#171717] dark:text-neutral-100">Share this profile</h2>
      <div className="mt-3 flex items-center gap-3">
        {qrUrl ? (
          <img
            width="96"
            height="96"
            alt={`QR code for ${profileName}'s profile`}
            src={qrUrl}
            className="h-24 w-24 flex-none rounded-xl border border-[#e5e5e5] bg-white p-2 dark:border-neutral-700 dark:bg-white"
          />
        ) : (
          <div className="h-24 w-24 flex-none rounded-xl border border-[#e5e5e5] bg-[#fafafa] dark:border-neutral-800 dark:bg-neutral-800" />
        )}
        <div className="min-w-0">
          <p className="text-[13px] leading-5 text-[#5f5f5f] dark:text-neutral-400">
            Scan to open {profileName}&apos;s profile, or copy the link.
          </p>
          <p className="mt-1 break-all text-[12px] font-semibold text-[#171717] dark:text-neutral-100">
            {profileUrl}
          </p>
          <button
            type="button"
            onClick={copy}
            className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold text-violet-800 dark:text-violet-300"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy profile link
          </button>
        </div>
      </div>
    </section>
  );
}
