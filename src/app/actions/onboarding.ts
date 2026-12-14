"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  DEFAULT_CONTACT_COUNTRY_CODE,
  normalizePhoneToE164,
} from "@/lib/security/contact-hmac";
import {
  optInAndRegisterOwnContactIdentifiers,
  updateSocialPrivacySettings,
} from "@/services/social-discovery.service";
import type { AttendanceVisibility } from "@/types/social";

const ALLOWED_VISIBILITIES = new Set<AttendanceVisibility>([
  "public",
  "connections",
  "private",
]);

export async function preparePhoneVerificationAction(input: {
  phone: string;
  countryCode?: string;
}): Promise<{ ok: boolean; e164Phone?: string; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: "Please sign in to verify your phone number." };
  }

  const countryCode = input.countryCode?.trim() || DEFAULT_CONTACT_COUNTRY_CODE;
  const e164Phone = normalizePhoneToE164(input.phone, countryCode);

  if (!e164Phone) {
    return {
      ok: false,
      error: "Please enter a valid phone number for the selected country code.",
    };
  }

  return { ok: true, e164Phone };
}

export async function completePhoneOnboardingAction(input: {
  allowContactDiscovery: boolean;
  attendanceVisibility?: AttendanceVisibility;
  defaultCountryCode?: string;
}): Promise<{
  ok: boolean;
  phone?: string;
  discoveryEnabled?: boolean;
  error?: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Please sign in to complete onboarding." };
    }

    if (!user.phone || !user.phone_confirmed_at) {
      return {
        ok: false,
        error: "Your phone number must be verified before completing this step.",
      };
    }

    const visibility: AttendanceVisibility =
      input.attendanceVisibility &&
      ALLOWED_VISIBILITIES.has(input.attendanceVisibility)
        ? input.attendanceVisibility
        : "public";

    await supabase.auth.updateUser({
      data: {
        ...user.user_metadata,
        phone_onboarding_completed: true,
      },
    });

    if (input.allowContactDiscovery) {
      await updateSocialPrivacySettings({
        attendance_visibility: visibility,
        allow_contact_discovery: true,
      });

      if (process.env.CONTACT_MATCH_PEPPER?.trim()) {
        await optInAndRegisterOwnContactIdentifiers({
          phone: user.phone,
          email: user.email ?? null,
          defaultCountryCode:
            input.defaultCountryCode ?? DEFAULT_CONTACT_COUNTRY_CODE,
        });
      }
    } else {
      await updateSocialPrivacySettings({
        attendance_visibility: visibility,
        allow_contact_discovery: false,
      });
    }

    revalidatePath("/onboarding");
    revalidatePath("/settings");
    revalidatePath("/settings/notifications");
    revalidatePath("/discover");
    revalidatePath("/profile");

    return {
      ok: true,
      phone: user.phone,
      discoveryEnabled: input.allowContactDiscovery,
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : "Unable to complete phone onboarding.",
    };
  }
}

export async function skipPhoneOnboardingAction(): Promise<{
  ok: boolean;
  error?: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Please sign in to continue." };
    }

    const { error } = await supabase.auth.updateUser({
      data: {
        ...user.user_metadata,
        phone_onboarding_completed: true,
      },
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : "Unable to skip onboarding right now.",
    };
  }
}
