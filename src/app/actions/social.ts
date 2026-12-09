"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  createServiceClient,
  dispatchVisualEventNotification,
} from "@/lib/notifications/engine";
import {
  disconnectContactDiscovery,
  getSocialAttendanceForEvents,
  getSocialPrivacySettings,
  getUserConnections,
  optInAndRegisterOwnContactIdentifiers,
  syncUserContacts,
  updateSocialPrivacySettings,
} from "@/services/social-discovery.service";
import type {
  ContactInputItem,
  ContactSyncResult,
  FriendAttendingSummary,
  SocialAttendanceMap,
  SocialPrivacySettings,
  SocialPrivacyUpdateInput,
} from "@/types/social";

function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    if (error.message.includes("CONTACT_MATCH_PEPPER")) {
      return "Contact matching is not configured on this server yet.";
    }
    return error.message;
  }
  return fallback;
}

export async function getSocialPrivacySettingsAction(): Promise<{
  ok: boolean;
  settings: SocialPrivacySettings | null;
  error?: string;
}> {
  try {
    const settings = await getSocialPrivacySettings();
    return { ok: true, settings };
  } catch (error) {
    return {
      ok: false,
      settings: null,
      error: extractErrorMessage(
        error,
        "Unable to load social privacy settings."
      ),
    };
  }
}

export async function updateSocialPrivacySettingsAction(
  input: SocialPrivacyUpdateInput
): Promise<{
  ok: boolean;
  settings?: SocialPrivacySettings;
  error?: string;
}> {
  try {
    const settings = await updateSocialPrivacySettings(input);
    revalidatePath("/settings/notifications");
    revalidatePath("/discover");
    revalidatePath("/");
    return { ok: true, settings };
  } catch (error) {
    return {
      ok: false,
      error: extractErrorMessage(
        error,
        "Unable to update social privacy settings."
      ),
    };
  }
}

export async function optInAndRegisterOwnContactIdentifiersAction(input: {
  phone?: string | null;
  email?: string | null;
  defaultCountryCode?: string;
}): Promise<{
  ok: boolean;
  registeredTypes?: Array<"phone" | "email">;
  settings?: SocialPrivacySettings;
  error?: string;
}> {
  try {
    const result = await optInAndRegisterOwnContactIdentifiers(input);
    revalidatePath("/settings/notifications");
    return {
      ok: true,
      registeredTypes: result.registeredTypes,
      settings: result.settings,
    };
  } catch (error) {
    return {
      ok: false,
      error: extractErrorMessage(
        error,
        "Unable to opt in to contact discovery."
      ),
    };
  }
}

export async function syncUserContactsAction(
  rawContacts: ContactInputItem[],
  defaultCountryCode?: string
): Promise<{
  ok: boolean;
  result?: ContactSyncResult;
  error?: string;
}> {
  try {
    const result = await syncUserContacts(rawContacts, defaultCountryCode);
    revalidatePath("/settings/notifications");
    revalidatePath("/discover");
    revalidatePath("/");
    return { ok: true, result };
  } catch (error) {
    return {
      ok: false,
      error: extractErrorMessage(error, "Unable to sync contacts."),
    };
  }
}

export async function disconnectContactDiscoveryAction(): Promise<{
  ok: boolean;
  error?: string;
}> {
  try {
    await disconnectContactDiscovery();
    revalidatePath("/settings/notifications");
    revalidatePath("/discover");
    revalidatePath("/");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: extractErrorMessage(
        error,
        "Unable to disconnect contact discovery."
      ),
    };
  }
}

export async function getUserConnectionsAction(limit = 50): Promise<{
  ok: boolean;
  connections: FriendAttendingSummary[];
  error?: string;
}> {
  try {
    const connections = await getUserConnections(limit);
    return { ok: true, connections };
  } catch (error) {
    return {
      ok: false,
      connections: [],
      error: extractErrorMessage(error, "Unable to load connections."),
    };
  }
}

export async function getSocialAttendanceForEventsAction(
  eventIds: string[]
): Promise<{
  ok: boolean;
  attendance: SocialAttendanceMap;
}> {
  if (!Array.isArray(eventIds) || eventIds.length === 0) {
    return { ok: true, attendance: {} };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { ok: true, attendance: {} };
    }

    const attendance = await getSocialAttendanceForEvents(user.id, eventIds);
    return { ok: true, attendance };
  } catch {
    return { ok: false, attendance: {} };
  }
}


const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_SHARE_RECIPIENTS = 50;

export async function shareEventWithConnectionsAction(input: {
  eventId: string;
  recipientUserIds: string[];
}): Promise<{ ok: boolean; sharedCount: number; error?: string }> {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return { ok: false, sharedCount: 0, error: "Please sign in to share this event." };
    }

    const eventId = typeof input?.eventId === "string" ? input.eventId.trim() : "";
    if (!UUID_PATTERN.test(eventId)) {
      return { ok: false, sharedCount: 0, error: "Invalid event." };
    }

    const requestedIds = Array.isArray(input?.recipientUserIds)
      ? Array.from(
          new Set(
            input.recipientUserIds
              .filter((id): id is string => typeof id === "string")
              .map((id) => id.trim())
              .filter((id) => UUID_PATTERN.test(id) && id !== user.id)
          )
        )
      : [];
    if (requestedIds.length === 0) {
      return { ok: false, sharedCount: 0, error: "Choose at least one connection to share with." };
    }
    if (requestedIds.length > MAX_SHARE_RECIPIENTS) {
      return {
        ok: false,
        sharedCount: 0,
        error: `You can share with up to ${MAX_SHARE_RECIPIENTS} connections at a time.`,
      };
    }

    const [{ data: event }, { data: attendance }, { data: matchingConnections }] = await Promise.all([
      supabase.from("events")
        .select("id, title, cover_image, start_at, city, venue_name, status")
        .eq("id", eventId)
        .eq("status", "published")
        .maybeSingle(),
      supabase.from("event_participants")
        .select("status")
        .eq("event_id", eventId)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.from("user_connections")
        .select("connected_user_id")
        .eq("user_id", user.id)
        .in("connected_user_id", requestedIds),
    ]);

    if (!event) {
      return { ok: false, sharedCount: 0, error: "This event is no longer available." };
    }
    if (!attendance || !["attending", "registered", "ticketed", "attended"].includes(attendance.status)) {
      return { ok: false, sharedCount: 0, error: "Confirm your attendance before sharing this event." };
    }

    const allowedIds = new Set((matchingConnections ?? []).map((connection) => connection.connected_user_id));
    const connectedRecipientIds = requestedIds.filter((id) => allowedIds.has(id));
    if (connectedRecipientIds.length === 0) {
      return { ok: false, sharedCount: 0, error: "Choose one of your EventSocial connections." };
    }

    const serviceClient = createServiceClient();
    const [
      { data: blockedByActor },
      { data: blockedActor },
      { data: recipientProfiles },
      { data: actorProfile },
    ] = await Promise.all([
      serviceClient
        .from("profile_blocks")
        .select("blocked_profile_id")
        .eq("blocker_id", user.id)
        .in("blocked_profile_id", connectedRecipientIds),
      serviceClient
        .from("profile_blocks")
        .select("blocker_id")
        .eq("blocked_profile_id", user.id)
        .in("blocker_id", connectedRecipientIds),
      serviceClient
        .from("profiles")
        .select("id, allow_social_notifications")
        .in("id", connectedRecipientIds),
      supabase
        .from("profiles")
        .select("display_name, full_name, username")
        .eq("id", user.id)
        .maybeSingle(),
    ]);

    const blockedIds = new Set<string>([
      ...(blockedByActor ?? []).map((row) => row.blocked_profile_id),
      ...(blockedActor ?? []).map((row) => row.blocker_id),
    ]);
    const disabledSocialIds = new Set<string>(
      (recipientProfiles ?? [])
        .filter((profile) => profile.allow_social_notifications === false)
        .map((profile) => profile.id)
    );
    const recipientUserIds = connectedRecipientIds.filter(
      (id) => !blockedIds.has(id) && !disabledSocialIds.has(id)
    );

    if (recipientUserIds.length === 0) {
      return {
        ok: false,
        sharedCount: 0,
        error: "Selected connections cannot receive event shares right now.",
      };
    }

    const actorName = actorProfile?.display_name || actorProfile?.full_name ||
      (actorProfile?.username ? `@${actorProfile.username}` : "Someone you know");

    const created = await dispatchVisualEventNotification({
      eventId: event.id,
      eventTitle: event.title,
      coverImage: event.cover_image,
      shortDescription: `${actorName} shared this event with you.`,
      startAt: event.start_at,
      city: event.city,
      venueName: event.venue_name,
      actionUrl: `/events/${event.id}`,
      actionLabel: "View event",
      whyRecommended: "A connection shared this event with you",
      recipientUserIds,
      dedupeKeyPrefix: `event-share-${event.id}-${user.id}-${Math.floor(Date.now() / 60000)}`,
      priority: "normal",
      type: "event_shared_by_connection",
      category: "social",
      presentationFormat: "social",
      supabaseClient: serviceClient,
    });

    if (created.length === 0) {
      return {
        ok: false,
        sharedCount: 0,
        error: "Selected connections have notifications paused or unavailable right now.",
      };
    }

    return { ok: true, sharedCount: created.length };
  } catch (error) {
    return {
      ok: false,
      sharedCount: 0,
      error: extractErrorMessage(error, "Unable to share this event right now."),
    };
  }
}
