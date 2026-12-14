"use client";

import { FormEvent, Suspense, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  Phone,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { safeAuthRedirect } from "@/lib/auth/redirect";
import { toast } from "@/hooks/use-toast";
import {
  completePhoneOnboardingAction,
  preparePhoneVerificationAction,
  skipPhoneOnboardingAction,
} from "@/app/actions/onboarding";
import { syncUserContactsAction } from "@/app/actions/social";
import type {
  AttendanceVisibility,
  ContactInputItem,
  FriendAttendingSummary,
} from "@/types/social";

const COUNTRY_CODES = [
  { value: "+234", label: "+234 (Nigeria)" },
  { value: "+233", label: "+233 (Ghana)" },
  { value: "+254", label: "+254 (Kenya)" },
  { value: "+44", label: "+44 (UK)" },
  { value: "+1", label: "+1 (US / Canada)" },
];

const VISIBILITY_OPTIONS: Array<{
  value: AttendanceVisibility;
  label: string;
  description: string;
}> = [
  {
    value: "public",
    label: "Public",
    description: "Anyone can see events you attend.",
  },
  {
    value: "connections",
    label: "Connections only",
    description: "Only matched connections see your attendance.",
  },
  {
    value: "private",
    label: "Only me",
    description: "Keep your attendance private.",
  },
];

function parseContactLines(rawText: string): ContactInputItem[] {
  const tokens = rawText
    .split(/[\n,;]+/)
    .map((token) => token.replace(/^["']+|["']+$/g, "").trim())
    .filter(Boolean);

  const items: ContactInputItem[] = [];
  for (const token of tokens) {
    if (token.includes("@")) {
      items.push({ email: token });
    } else if (/\d/.test(token)) {
      items.push({ phone: token });
    }
    if (items.length >= 500) break;
  }
  return items;
}

function OnboardingContent() {
  const router = useRouter();
  const params = useSearchParams();
  const supabase = createClient();

  const next = safeAuthRedirect(params.get("next"));
  const mode = params.get("mode") === "manage" ? "manage" : "onboarding";

  const [initializing, setInitializing] = useState(true);
  const [step, setStep] = useState<"phone" | "otp" | "connections">("phone");
  const [countryCode, setCountryCode] = useState("+234");
  const [phoneInput, setPhoneInput] = useState("");
  const [e164Phone, setE164Phone] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [allowContactDiscovery, setAllowContactDiscovery] = useState(true);
  const [attendanceVisibility, setAttendanceVisibility] =
    useState<AttendanceVisibility>("public");
  const [existingVerifiedPhone, setExistingVerifiedPhone] = useState<string | null>(
    null
  );
  const [contactsInput, setContactsInput] = useState("");
  const [matchedConnections, setMatchedConnections] = useState<
    FriendAttendingSummary[]
  >([]);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;

    async function loadUserState() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!active) return;

      if (!user) {
        router.replace(`/login?next=${encodeURIComponent("/onboarding")}`);
        return;
      }

      if (user.phone_confirmed_at && user.phone) {
        setExistingVerifiedPhone(user.phone);
        setPhoneInput(user.phone);
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("allow_contact_discovery, attendance_visibility")
        .eq("id", user.id)
        .maybeSingle();

      if (!active) return;

      if (profile) {
        if (
          profile.attendance_visibility === "connections" ||
          profile.attendance_visibility === "private" ||
          profile.attendance_visibility === "public"
        ) {
          setAttendanceVisibility(profile.attendance_visibility);
        }
        if (mode === "manage") {
          setAllowContactDiscovery(Boolean(profile.allow_contact_discovery));
        }
      }

      setInitializing(false);
    }

    void loadUserState();

    return () => {
      active = false;
    };
  }, [mode, router, supabase]);

  function handleSendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setStatusMessage("");

    startTransition(async () => {
      const prep = await preparePhoneVerificationAction({
        phone: phoneInput,
        countryCode,
      });

      if (!prep.ok || !prep.e164Phone) {
        setError(prep.error || "Please enter a valid phone number.");
        return;
      }

      const targetPhone = prep.e164Phone;

      if (existingVerifiedPhone === targetPhone) {
        const res = await completePhoneOnboardingAction({
          allowContactDiscovery,
          attendanceVisibility,
          defaultCountryCode: countryCode,
        });
        if (!res.ok) {
          setError(res.error || "Unable to update phone preferences.");
          return;
        }
        toast.success("Phone and privacy preferences saved.");
        if (allowContactDiscovery && mode !== "manage") {
          setE164Phone(targetPhone);
          setStep("connections");
        } else {
          window.location.assign(next);
        }
        return;
      }

      const { error: updateError } = await supabase.auth.updateUser({
        phone: targetPhone,
      });

      if (updateError) {
        setError(updateError.message);
        return;
      }

      setE164Phone(targetPhone);
      setOtpCode("");
      setStatusMessage(`We sent a verification code to ${targetPhone}.`);
      setStep("otp");
    });
  }

  function handleVerifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setStatusMessage("");

    const trimmedToken = otpCode.trim();
    if (!trimmedToken) {
      setError("Enter the verification code sent to your phone.");
      return;
    }

    startTransition(async () => {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        phone: e164Phone,
        token: trimmedToken,
        type: "phone_change",
      });

      if (verifyError) {
        setError(verifyError.message);
        return;
      }

      const completion = await completePhoneOnboardingAction({
        allowContactDiscovery,
        attendanceVisibility,
        defaultCountryCode: countryCode,
      });

      if (!completion.ok) {
        setError(completion.error || "Could not finish phone setup.");
        return;
      }

      setExistingVerifiedPhone(e164Phone);
      toast.success("Phone number verified!");

      if (allowContactDiscovery && mode !== "manage") {
        setStep("connections");
      } else {
        window.location.assign(next);
      }
    });
  }

  function handleResendOtp() {
    if (!e164Phone) return;
    setError("");
    setStatusMessage("");

    startTransition(async () => {
      const { error: resendError } = await supabase.auth.updateUser({
        phone: e164Phone,
      });

      if (resendError) {
        setError(resendError.message);
        return;
      }

      setStatusMessage(`A new verification code was sent to ${e164Phone}.`);
    });
  }

  function handleMatchConnections(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setStatusMessage("");

    const items = parseContactLines(contactsInput);
    if (items.length === 0) {
      setError("Add at least one phone number or email address to match.");
      return;
    }

    startTransition(async () => {
      const res = await syncUserContactsAction(items, countryCode);
      if (!res.ok || !res.result) {
        setError(res.error || "Unable to match connections right now.");
        return;
      }

      setMatchedConnections(res.result.connections);
      setStatusMessage(
        res.result.matchedCount > 0
          ? `Matched ${res.result.matchedCount} connection${
              res.result.matchedCount === 1 ? "" : "s"
            } on EventSocial.`
          : "No matches found yet. You can sync contacts anytime in Privacy Settings."
      );
    });
  }

  function handleSkip() {
    setError("");
    startTransition(async () => {
      await skipPhoneOnboardingAction();
      window.location.assign(next);
    });
  }

  if (initializing) {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-[#faf9ff] px-4 dark:bg-neutral-950">
        <Loader2 className="h-6 w-6 animate-spin text-violet-600" />
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-[#faf9ff] px-4 py-10 sm:px-6 sm:py-14 dark:bg-neutral-950">
      <div className="mx-auto max-w-lg rounded-3xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-9 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xl font-bold tracking-tight text-neutral-950 dark:text-neutral-100"
          >
            <Image
              src="/icons/icon-192.png"
              alt=""
              width={32}
              height={32}
              className="h-8 w-8 rounded-lg object-contain"
            />
            EventSocial<span className="text-violet-600">.</span>
          </Link>

          <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-semibold text-violet-800 dark:bg-violet-500/20 dark:text-violet-300">
            {mode === "manage" ? "Phone & Privacy" : "Account Setup"}
          </span>
        </div>

        {step === "phone" && (
          <form onSubmit={handleSendCode} className="mt-7 space-y-5">
            <div>
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                <Phone className="h-5 w-5" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-neutral-950 dark:text-neutral-100">
                Add and verify your phone number
              </h1>
              <p className="mt-1.5 text-sm leading-6 text-neutral-500 dark:text-neutral-400">
                Verify your phone number so friends who already have it can find you and match connections, subject to your privacy settings.
              </p>
            </div>

            {existingVerifiedPhone && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Verified phone on account: {existingVerifiedPhone}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-[170px_1fr]">
              <div>
                <label
                  htmlFor="onboarding-country-code"
                  className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
                >
                  Country code
                </label>
                <select
                  id="onboarding-country-code"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  disabled={isPending}
                  className="mt-1.5 h-11 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm text-neutral-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                >
                  {COUNTRY_CODES.map((cc) => (
                    <option key={cc.value} value={cc.value}>
                      {cc.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="onboarding-phone"
                  className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
                >
                  Phone number
                </label>
                <input
                  id="onboarding-phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="0801 234 5678"
                  disabled={isPending}
                  className="mt-1.5 h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-800/40">
              <div className="flex items-center gap-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                <ShieldCheck className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                Privacy &amp; Discovery Controls
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-5 text-neutral-700 dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={allowContactDiscovery}
                  onChange={(e) => setAllowContactDiscovery(e.target.checked)}
                  disabled={isPending}
                  className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-violet-600 focus:ring-violet-500"
                />
                <span>
                  Allow people who have my phone number or email to discover me and match connections using one-way HMAC hashes.
                </span>
              </label>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Who can see your event attendance?
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {VISIBILITY_OPTIONS.map((opt) => {
                    const selected = attendanceVisibility === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setAttendanceVisibility(opt.value)}
                        className={`rounded-xl border p-2.5 text-left transition ${
                          selected
                            ? "border-violet-600 bg-violet-50 dark:border-violet-500 dark:bg-violet-500/15"
                            : "border-neutral-200 bg-white hover:border-neutral-300 dark:border-neutral-700 dark:bg-neutral-900"
                        }`}
                      >
                        <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                          {opt.label}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-4 text-neutral-500 dark:text-neutral-400">
                          {opt.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
              >
                {error}
              </p>
            )}

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="submit"
                disabled={isPending}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:opacity-60"
              >
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Lock className="h-4 w-4" />
                )}
                {existingVerifiedPhone === phoneInput.trim()
                  ? "Save & continue"
                  : "Send verification code"}
              </button>

              <button
                type="button"
                onClick={handleSkip}
                disabled={isPending}
                className="h-10 w-full rounded-xl border border-neutral-200 bg-white px-4 text-xs font-semibold text-neutral-600 transition hover:bg-neutral-50 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                Skip for now
              </button>
            </div>
          </form>
        )}

        {step === "otp" && (
          <form onSubmit={handleVerifyOtp} className="mt-7 space-y-5">
            <div>
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                <Sparkles className="h-5 w-5" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-neutral-950 dark:text-neutral-100">
                Verify your phone
              </h1>
              <p className="mt-1.5 text-sm leading-6 text-neutral-500 dark:text-neutral-400">
                Enter the 6-digit SMS code sent to{" "}
                <strong className="text-neutral-900 dark:text-neutral-100">
                  {e164Phone}
                </strong>
                .
              </p>
            </div>

            <div>
              <label
                htmlFor="phone-otp"
                className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Verification code
              </label>
              <input
                id="phone-otp"
                type="text"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\s/g, ""))}
                placeholder="123456"
                disabled={isPending}
                className="mt-1.5 h-12 w-full rounded-xl border border-neutral-200 bg-white px-4 text-center text-lg tracking-[0.3em] text-neutral-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
              />
            </div>

            {statusMessage && (
              <p
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
              >
                {statusMessage}
              </p>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isPending}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:opacity-60"
            >
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Verify phone number
            </button>

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setStatusMessage("");
                  setStep("phone");
                }}
                disabled={isPending}
                className="font-semibold text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
              >
                Change phone number
              </button>
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={isPending}
                className="font-semibold text-violet-600 hover:text-violet-800 dark:text-violet-400"
              >
                Resend code
              </button>
            </div>
          </form>
        )}

        {step === "connections" && (
          <div className="mt-7 space-y-5">
            <div>
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                <Users className="h-5 w-5" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-neutral-950 dark:text-neutral-100">
                Phone verified! Match connections
              </h1>
              <p className="mt-1.5 text-sm leading-6 text-neutral-500 dark:text-neutral-400">
                Your phone ({e164Phone}) is now verified and discoverable. Optionally paste friends&apos; phone numbers or emails below to connect now, or continue to EventSocial.
              </p>
            </div>

            <form onSubmit={handleMatchConnections} className="space-y-3">
              <label
                htmlFor="onboarding-contacts"
                className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Phone numbers or emails (one per line or comma-separated)
              </label>
              <textarea
                id="onboarding-contacts"
                rows={3}
                value={contactsInput}
                onChange={(e) => setContactsInput(e.target.value)}
                placeholder={"+2348012345678\nfriend@example.com"}
                disabled={isPending}
                className="w-full rounded-xl border border-neutral-200 bg-white p-3 text-xs text-neutral-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
              />

              {statusMessage && (
                <p
                  role="status"
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
                >
                  {statusMessage}
                </p>
              )}

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
                >
                  {error}
                </p>
              )}

              {matchedConnections.length > 0 && (
                <ul className="space-y-2 rounded-2xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-800/50">
                  {matchedConnections.map((conn) => (
                    <li
                      key={conn.user_id}
                      className="flex items-center justify-between text-xs font-medium text-neutral-900 dark:text-neutral-100"
                    >
                      <span>{conn.display_name || conn.username || "EventSocial member"}</span>
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                        Connected
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="submit"
                  disabled={isPending || !contactsInput.trim()}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 text-xs font-semibold text-violet-700 transition hover:bg-violet-100 disabled:opacity-50 dark:border-violet-800 dark:bg-violet-500/15 dark:text-violet-300"
                >
                  <UserPlus className="h-4 w-4" />
                  Match connections
                </button>
                <button
                  type="button"
                  onClick={() => window.location.assign(next)}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 text-sm font-semibold text-white transition hover:bg-violet-700"
                >
                  Continue
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </main>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-[#faf9ff] px-4 dark:bg-neutral-950">
          <Loader2 className="h-6 w-6 animate-spin text-violet-600" />
        </main>
      }
    >
      <OnboardingContent />
    </Suspense>
  );
}
