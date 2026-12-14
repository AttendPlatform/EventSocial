"use client";

import { useEffect, useId, useMemo, useState, useTransition } from "react";
import {
  CheckCircle2,
  Lock,
  ShieldCheck,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  disconnectContactDiscoveryAction,
  optInAndRegisterOwnContactIdentifiersAction,
  syncUserContactsAction,
} from "@/app/actions/social";
import { OptimizedImage } from "@/components/ui/OptimizedImage";
import { toast } from "@/hooks/use-toast";
import type {
  ContactInputItem,
  ContactSyncResult,
  SocialPrivacySettings,
} from "@/types/social";

interface ContactDiscoveryModalProps {
  open: boolean;
  onClose: () => void;
  initialSettings: SocialPrivacySettings;
  userEmail?: string | null;
  userPhone?: string | null;
  onSettingsChange?: (settings: SocialPrivacySettings) => void;
}

interface ContactsNavigator extends Navigator {
  contacts?: {
    select: (
      properties: string[],
      options?: { multiple?: boolean }
    ) => Promise<Array<{ tel?: string[]; email?: string[] }>>;
  };
}

const COUNTRY_CODES = [
  { value: "+234", label: "+234 (Nigeria)" },
  { value: "+233", label: "+233 (Ghana)" },
  { value: "+254", label: "+254 (Kenya)" },
  { value: "+44", label: "+44 (UK)" },
  { value: "+1", label: "+1 (US / Canada)" },
];

const MAX_CLIENT_CONTACTS = 500;

function parseRawContactLines(rawText: string): ContactInputItem[] {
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
    if (items.length >= MAX_CLIENT_CONTACTS) {
      break;
    }
  }
  return items;
}

function parseVcfOrCsvText(content: string, fileName: string): ContactInputItem[] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".vcf")) {
    const items: ContactInputItem[] = [];
    const lines = content.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (/^TEL[;:]/i.test(trimmed)) {
        const value = trimmed.split(":").slice(1).join(":").trim();
        if (value) items.push({ phone: value });
      } else if (/^EMAIL[;:]/i.test(trimmed)) {
        const value = trimmed.split(":").slice(1).join(":").trim();
        if (value) items.push({ email: value });
      }
      if (items.length >= MAX_CLIENT_CONTACTS) break;
    }
    return items;
  }

  return parseRawContactLines(content);
}

export function ContactDiscoveryModal({
  open,
  onClose,
  initialSettings,
  userEmail,
  userPhone,
  onSettingsChange,
}: ContactDiscoveryModalProps) {
  const titleId = useId();
  const [localSettings, setLocalSettings] =
    useState<SocialPrivacySettings | null>(null);
  const [consentCheckedInput, setConsentCheckedInput] = useState<boolean | null>(
    null
  );
  const [ownPhoneInput, setOwnPhoneInput] = useState<string | null>(null);
  const [ownEmailInput, setOwnEmailInput] = useState<string | null>(null);
  const [countryCode, setCountryCode] = useState("+234");
  const [rawContactsInput, setRawContactsInput] = useState("");
  const [syncResult, setSyncResult] = useState<ContactSyncResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const settings = localSettings ?? initialSettings;
  const consentChecked = consentCheckedInput ?? settings.allow_contact_discovery;
  const ownPhone = ownPhoneInput ?? userPhone ?? "";
  const ownEmail = ownEmailInput ?? userEmail ?? "";

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const supportsNativeContactPicker = useMemo(() => {
    if (typeof window === "undefined") return false;
    const nav = navigator as ContactsNavigator;
    return Boolean(nav.contacts && typeof nav.contacts.select === "function");
  }, []);

  if (!open) return null;

  function handleOptIn(event: React.FormEvent) {
    event.preventDefault();
    setErrorMessage(null);

    if (!consentChecked) {
      setErrorMessage("Please confirm your consent to enable contact discovery.");
      return;
    }

    startTransition(async () => {
      const res = await optInAndRegisterOwnContactIdentifiersAction({
        phone: ownPhone.trim() || null,
        email: ownEmail.trim() || null,
        defaultCountryCode: countryCode,
      });

      if (!res.ok || !res.settings) {
        const message = res.error ?? "Unable to enable contact discovery.";
        setErrorMessage(message);
        toast.error(message);
        return;
      }

      setLocalSettings(res.settings);
      onSettingsChange?.(res.settings);
      toast.success("Contact discovery enabled.");
    });
  }

  function runContactSync(contacts: ContactInputItem[]) {
    if (contacts.length === 0) {
      setErrorMessage("Add at least one phone number or email address to match.");
      return;
    }

    setErrorMessage(null);
    startTransition(async () => {
      const res = await syncUserContactsAction(contacts, countryCode);
      if (!res.ok || !res.result) {
        const message = res.error ?? "Unable to sync contacts.";
        setErrorMessage(message);
        toast.error(message);
        return;
      }

      setSyncResult(res.result);
      if (res.result.matchedCount > 0) {
        toast.success(
          `Found ${res.result.matchedCount} connection${
            res.result.matchedCount === 1 ? "" : "s"
          } on EventSocial.`
        );
      } else {
        toast.success("Contact check finished. No new matches found yet.");
      }
    });
  }

  async function handleNativePicker() {
    setErrorMessage(null);
    const nav = navigator as ContactsNavigator;
    if (!nav.contacts?.select) {
      setErrorMessage("Native Contact Picker is not supported on this browser.");
      return;
    }

    try {
      const selected = await nav.contacts.select(["tel", "email"], {
        multiple: true,
      });

      const items: ContactInputItem[] = [];
      for (const entry of selected) {
        for (const tel of entry.tel ?? []) {
          items.push({ phone: tel });
          if (items.length >= MAX_CLIENT_CONTACTS) break;
        }
        for (const email of entry.email ?? []) {
          items.push({ email });
          if (items.length >= MAX_CLIENT_CONTACTS) break;
        }
        if (items.length >= MAX_CLIENT_CONTACTS) break;
      }

      if (items.length === 0) {
        setErrorMessage("No phone numbers or emails were selected.");
        return;
      }

      runContactSync(items);
    } catch {
      setErrorMessage("Contact picker was cancelled or unavailable.");
    }
  }

  async function handleFileUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setErrorMessage("Please upload a CSV or VCF file smaller than 2 MB.");
      return;
    }

    const content = await file.text();
    const parsed = parseVcfOrCsvText(content, file.name);
    if (parsed.length === 0) {
      setErrorMessage("No phone numbers or emails were found in that file.");
      return;
    }

    runContactSync(parsed);
  }

  function handleDisconnect() {
    setErrorMessage(null);
    startTransition(async () => {
      const res = await disconnectContactDiscoveryAction();
      if (!res.ok) {
        const message = res.error ?? "Unable to disconnect contact discovery.";
        setErrorMessage(message);
        toast.error(message);
        return;
      }

      const nextSettings: SocialPrivacySettings = {
        ...settings,
        allow_contact_discovery: false,
        contact_discovery_consented_at: null,
      };
      setLocalSettings(nextSettings);
      setConsentCheckedInput(false);
      setSyncResult(null);
      setRawContactsInput("");
      onSettingsChange?.(nextSettings);
      toast.success("Contact discovery disconnected and synced matches removed.");
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-neutral-200 bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-violet-700">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2
                id={titleId}
                className="text-lg font-bold tracking-tight text-neutral-950"
              >
                Find friends on EventSocial
              </h2>
              <p className="text-xs text-neutral-500">
                Optional opt-in contact discovery
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close contact discovery modal"
            className="rounded-full p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 rounded-2xl border border-violet-100 bg-violet-50/70 p-4 text-xs leading-relaxed text-neutral-700">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-violet-700" />
            <div className="space-y-1.5">
              <p className="font-semibold text-neutral-900">
                How EventSocial protects your address book
              </p>
              <ul className="list-disc space-y-1 pl-4 text-neutral-600">
                <li>
                  Phone numbers and emails are normalized and one-way HMAC-SHA256
                  hashed on the server.
                </li>
                <li>
                  Your raw contact list is never saved or stored by EventSocial.
                </li>
                <li>
                  Only people who also opted in to contact discovery can be
                  matched.
                </li>
              </ul>
            </div>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
          >
            {errorMessage}
          </div>
        )}

        {!settings.allow_contact_discovery ? (
          <form onSubmit={handleOptIn} className="mt-5 space-y-4">
            <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
              <div>
                <label
                  htmlFor="contact-country-code"
                  className="block text-xs font-semibold text-neutral-800"
                >
                  Country code
                </label>
                <select
                  id="contact-country-code"
                  value={countryCode}
                  onChange={(event) => setCountryCode(event.target.value)}
                  disabled={isPending}
                  className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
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
                  htmlFor="own-contact-phone"
                  className="block text-xs font-semibold text-neutral-800"
                >
                  Your phone number (optional)
                </label>
                <input
                  id="own-contact-phone"
                  type="tel"
                  value={ownPhone}
                  onChange={(event) => setOwnPhoneInput(event.target.value)}
                  placeholder="0801 234 5678"
                  disabled={isPending}
                  className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="own-contact-email"
                className="block text-xs font-semibold text-neutral-800"
              >
                Your discoverable email
              </label>
              <input
                id="own-contact-email"
                type="email"
                value={ownEmail}
                onChange={(event) => setOwnEmailInput(event.target.value)}
                placeholder="you@example.com"
                disabled={isPending}
                className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
              />
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-neutral-200 p-3 text-xs text-neutral-700">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(event) => setConsentCheckedInput(event.target.checked)}
                disabled={isPending}
                className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-violet-600 focus:ring-violet-500"
              />
              <span>
                I explicitly opt in to let friends who already have my phone or
                email find me on EventSocial via hashed identifiers. I can disconnect
                at any time.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isPending}
                className="rounded-xl border border-neutral-200 px-4 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-violet-700 disabled:opacity-60"
              >
                <Lock className="h-3.5 w-3.5" />
                {isPending ? "Saving consent..." : "Opt in & continue"}
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-5 space-y-5">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Contact discovery is active for your account
              </span>

              <select
                aria-label="Default country code for local numbers"
                value={countryCode}
                onChange={(event) => setCountryCode(event.target.value)}
                disabled={isPending}
                className="rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[11px] font-medium text-neutral-800 outline-none"
              >
                {COUNTRY_CODES.map((cc) => (
                  <option key={cc.value} value={cc.value}>
                    {cc.label}
                  </option>
                ))}
              </select>
            </div>

            {supportsNativeContactPicker && (
              <button
                type="button"
                onClick={handleNativePicker}
                disabled={isPending}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-violet-700 disabled:opacity-60"
              >
                <UserPlus className="h-4 w-4" />
                Choose from device contacts
              </button>
            )}

            <div>
              <label
                htmlFor="manual-contacts-input"
                className="block text-xs font-semibold text-neutral-800"
              >
                Paste phone numbers or emails (one per line or comma-separated)
              </label>
              <textarea
                id="manual-contacts-input"
                rows={4}
                value={rawContactsInput}
                onChange={(event) => setRawContactsInput(event.target.value)}
                placeholder={"08012345678\nfriend@example.com\n+2348098765432"}
                disabled={isPending}
                className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
              />
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50">
                  <Upload className="h-3.5 w-3.5" />
                  Upload CSV / VCF
                  <input
                    type="file"
                    accept=".csv,.txt,.vcf"
                    onChange={handleFileUpload}
                    disabled={isPending}
                    className="sr-only"
                  />
                </label>

                <button
                  type="button"
                  onClick={() =>
                    runContactSync(parseRawContactLines(rawContactsInput))
                  }
                  disabled={isPending || !rawContactsInput.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-neutral-950 px-4 py-2 text-xs font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-50"
                >
                  <Users className="h-3.5 w-3.5" />
                  {isPending ? "Matching..." : "Match contacts"}
                </button>
              </div>
            </div>

            {syncResult && (
              <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
                <p className="text-xs font-semibold text-neutral-900">
                  {syncResult.matchedCount > 0
                    ? `Matched ${syncResult.matchedCount} friend${
                        syncResult.matchedCount === 1 ? "" : "s"
                      } on EventSocial`
                    : "No new connections found from that batch"}
                </p>
                <p className="mt-0.5 text-[11px] text-neutral-500">
                  Checked {syncResult.submittedCount} unique identifier
                  {syncResult.submittedCount === 1 ? "" : "s"}
                  {syncResult.skippedCount > 0
                    ? ` (${syncResult.skippedCount} invalid skipped)`
                    : ""}
                  .
                </p>

                {syncResult.connections.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {syncResult.connections.map((friend) => {
                      const label =
                        friend.display_name ||
                        (friend.username ? `@${friend.username}` : "EventSocial member");
                      return (
                        <li
                          key={friend.user_id}
                          className="flex items-center gap-2.5 rounded-xl bg-white px-3 py-2 shadow-xs"
                        >
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-violet-100 text-[11px] font-semibold text-violet-700">
                            {friend.avatar_url ? (
                              <OptimizedImage
                                src={friend.avatar_url}
                                alt=""
                                width={28}
                                height={28}
                                sizes="28px"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              label.charAt(0).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-neutral-900">
                              {label}
                            </p>
                            {friend.username && (
                              <p className="truncate text-[11px] text-neutral-500">
                                @{friend.username}
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-4">
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={isPending}
                className="text-xs font-semibold text-red-600 transition hover:text-red-700 disabled:opacity-50"
              >
                Disconnect &amp; remove synced matches
              </button>

              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-neutral-200 px-4 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
