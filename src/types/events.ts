import type { Database } from "@/lib/supabase/database.types";

export type ParticipationModel =
  Database["public"]["Enums"]["participation_model"];

export type EventStatus = Database["public"]["Enums"]["event_status"];

export interface FreeParticipationConfig {
  type?: "free";
}

export interface RegistrationParticipationConfig {
  require_approval?: boolean;
  questions?: (string | Record<string, unknown>)[];
  max_attendees?: number | null;
  registration_deadline?: string | null;
  require_phone?: boolean;
  require_organization?: boolean;
  require_job_title?: boolean;
  custom_question?: string | null;
}

export const SUPPORTED_CURRENCIES = ["NGN", "USD", "GBP", "EUR"] as const;

export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export const CURRENCY_OPTIONS: ReadonlyArray<{
  code: SupportedCurrency;
  symbol: string;
  label: string;
}> = [
  { code: "NGN", symbol: "₦", label: "NGN (₦)" },
  { code: "USD", symbol: "$", label: "USD ($)" },
  { code: "GBP", symbol: "£", label: "GBP (£)" },
  { code: "EUR", symbol: "€", label: "EUR (€)" },
];

export function getCurrencySymbol(currency?: string | null): string {
  const normalized = typeof currency === "string" ? currency.trim().toUpperCase() : "";
  const match = CURRENCY_OPTIONS.find((option) => option.code === normalized);
  return match?.symbol ?? "₦";
}

export interface PaidParticipationConfig {
  ticket_price: number;
  currency: SupportedCurrency | string;
  max_tickets?: number | null;
  ticket_capacity?: number | null;
  ticket_tier_name?: string;
  refund_policy?: string | null;
}

export interface ExternalParticipationConfig {
  external_ticket_url: string;
  external_provider_name?: string | null;
}

export type ParticipationConfig =
  | FreeParticipationConfig
  | RegistrationParticipationConfig
  | PaidParticipationConfig
  | ExternalParticipationConfig
  | Record<string, unknown>;

export interface EventCreationValidationResult {
  valid: boolean;
  errors: string[];
}
