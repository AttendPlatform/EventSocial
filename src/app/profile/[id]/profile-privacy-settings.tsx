"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/hooks/use-toast";
import type { AttendanceVisibility } from "@/types/social";

function normalizeVisibility(value: string): AttendanceVisibility {
  if (value === "connections" || value === "private") return value;
  return "public";
}

export function ProfilePrivacySettings({
  profileId,
  defaultVisibility,
}: {
  profileId: string;
  defaultVisibility: string;
}) {
  const router = useRouter();
  const supabase = createClient();
  const [value, setValue] = useState<AttendanceVisibility>(() =>
    normalizeVisibility(defaultVisibility)
  );
  const [saving, setSaving] = useState(false);

  const update = async (next: AttendanceVisibility) => {
    if (saving || next === value) return;
    const previous = value;
    setValue(next);
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({ attendance_visibility: next, updated_at: new Date().toISOString() })
      .eq("id", profileId);
    setSaving(false);
    if (error) {
      setValue(previous);
      toast.error("Could not update default privacy");
      return;
    }
    toast.success("Default privacy saved");
    router.refresh();
  };

  const hintText =
    value === "public"
      ? "While this is Public, visitors can turn on updates about events you attend and campaigns you join."
      : value === "connections"
        ? "While this is Connections, only matched connections can see new events you attend and campaigns you join."
        : "While this is Only me, new events you attend and campaigns you join stay private unless you override an item.";

  return (
    <>
      <section id="privacy-settings" className="rounded-[18px] border border-[#e5e5e5] bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-[15px] font-semibold text-[#171717] dark:text-neutral-100">Default privacy</h2>
        <p className="mt-1.5 text-[13px] leading-5 text-[#5f5f5f] dark:text-neutral-400">
          Applies to new events you attend and campaigns you join. You can change any item.
        </p>
        <p className="mt-3 rounded-[10px] bg-[#f5f3ff] px-3 py-2.5 text-[13px] leading-5 text-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
          {hintText}
        </p>
        <div role="radiogroup" aria-label="Default visibility" className="mt-3 flex flex-col gap-2">
          <button
            type="button"
            role="radio"
            aria-checked={value === "public"}
            disabled={saving}
            onClick={() => update("public")}
            className={
              "flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm font-semibold transition " +
              (value === "public"
                ? "border-violet-700 bg-[#f5f3ff] text-[#171717] dark:border-violet-500 dark:bg-violet-500/15 dark:text-neutral-100"
                : "border-[#d4d4d4] bg-white text-[#171717] dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200")
            }
          >
            <span
              className={
                "h-[18px] w-[18px] rounded-full border-[1.5px] bg-white dark:bg-neutral-900 " +
                (value === "public" ? "border-[5px] border-violet-700 dark:border-violet-500" : "border-[#a3a3a3] dark:border-neutral-600")
              }
            />
            Public
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={value === "connections"}
            disabled={saving}
            onClick={() => update("connections")}
            className={
              "flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm font-semibold transition " +
              (value === "connections"
                ? "border-violet-700 bg-[#f5f3ff] text-[#171717] dark:border-violet-500 dark:bg-violet-500/15 dark:text-neutral-100"
                : "border-[#d4d4d4] bg-white text-[#171717] dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200")
            }
          >
            <span
              className={
                "h-[18px] w-[18px] rounded-full border-[1.5px] bg-white dark:bg-neutral-900 " +
                (value === "connections" ? "border-[5px] border-violet-700 dark:border-violet-500" : "border-[#a3a3a3] dark:border-neutral-600")
              }
            />
            <Users className="h-4 w-4" />
            Connections
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={value === "private"}
            disabled={saving}
            onClick={() => update("private")}
            className={
              "flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm font-semibold transition " +
              (value === "private"
                ? "border-violet-700 bg-[#f5f3ff] text-[#171717] dark:border-violet-500 dark:bg-violet-500/15 dark:text-neutral-100"
                : "border-[#d4d4d4] bg-white text-[#171717] dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200")
            }
          >
            <span
              className={
                "h-[18px] w-[18px] rounded-full border-[1.5px] bg-white dark:bg-neutral-900 " +
                (value === "private" ? "border-[5px] border-violet-700 dark:border-violet-500" : "border-[#a3a3a3] dark:border-neutral-600")
              }
            />
            Only me
          </button>
        </div>
        {saving && <p className="mt-2 text-xs text-[#737373] dark:text-neutral-400">Saving...</p>}
      </section>
      <section className="rounded-[18px] border border-dashed border-[#d4d4d4] bg-[#fafafa] p-[18px] dark:border-neutral-800 dark:bg-neutral-900/60">
        <div className="flex items-start gap-3">
          <LockKeyhole className="mt-0.5 h-[18px] w-[18px] flex-none text-[#525252] dark:text-neutral-400" />
          <div>
            <p className="text-sm font-semibold text-[#171717] dark:text-neutral-100">Always public</p>
            <p className="mt-1 text-[13px] leading-5 text-[#5f5f5f] dark:text-neutral-400">
              Events you host and campaigns you create appear on your profile so people can find
              and join them. Attendee lists of your events follow each attendee&apos;s own setting.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
