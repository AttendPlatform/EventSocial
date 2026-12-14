import "server-only";

import { dispatchVisualEventNotification } from "@/lib/notifications/engine";
import {
  computeEmailHmac,
  computePhoneHmac,
  DEFAULT_CONTACT_COUNTRY_CODE,
  hashContactBatch,
  MAX_CONTACT_BATCH_SIZE,
} from "@/lib/security/contact-hmac";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import type {
  AttendanceVisibility,
  ConnectionSource,
  ContactInputItem,
  ContactSyncResult,
  FriendAttendingNotificationResult,
  FriendAttendingSummary,
  SocialAttendanceMap,
  SocialPrivacySettings,
  SocialPrivacyUpdateInput,
} from "@/types/social";

const ALLOWED_VISIBILITIES = new Set<AttendanceVisibility>([
  "public",
  "connections",
  "private",
]);
const ALLOWED_SOURCES = new Set<ConnectionSource>([
  "contact_match",
  "mutual_event",
  "manual",
]);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const MAX_SOCIAL_EVENT_BATCH = 100;
const NOTIFICATION_CHUNK_SIZE = 20;

const SOCIAL_PRIVACY_COLUMNS =
  "attendance_visibility, allow_social_notifications, allow_social_recommendations, allow_contact_discovery, contact_discovery_consented_at";

function normalizeVisibility(value: string | null | undefined): AttendanceVisibility {
  if (value && ALLOWED_VISIBILITIES.has(value as AttendanceVisibility)) {
    return value as AttendanceVisibility;
  }
  return "public";
}

function normalizeConnectionSource(value: string | null | undefined): ConnectionSource {
  if (value && ALLOWED_SOURCES.has(value as ConnectionSource)) {
    return value as ConnectionSource;
  }
  return "contact_match";
}

function mapPrivacyRow(row: {
  attendance_visibility: string;
  allow_social_notifications: boolean;
  allow_social_recommendations: boolean;
  allow_contact_discovery: boolean;
  contact_discovery_consented_at: string | null;
}): SocialPrivacySettings {
  return {
    attendance_visibility: normalizeVisibility(row.attendance_visibility),
    allow_social_notifications: row.allow_social_notifications,
    allow_social_recommendations: row.allow_social_recommendations,
    allow_contact_discovery: row.allow_contact_discovery,
    contact_discovery_consented_at: row.contact_discovery_consented_at,
  };
}

export async function getSocialPrivacySettings(): Promise<SocialPrivacySettings | null> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const { data, error } = await supabase
    .from("profiles")
    .select(SOCIAL_PRIVACY_COLUMNS)
    .eq("id", user.id)
    .maybeSingle();

  if (error || !data) {
    if (error) {
      throw new Error(`Failed to load social privacy settings: ${error.message}`);
    }
    return null;
  }

  return mapPrivacyRow(data);
}

export async function updateSocialPrivacySettings(
  input: SocialPrivacyUpdateInput
): Promise<SocialPrivacySettings> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("Authentication required.");
  }

  if (
    input.attendance_visibility !== undefined &&
    !ALLOWED_VISIBILITIES.has(input.attendance_visibility)
  ) {
    throw new Error("Invalid attendance visibility option.");
  }

  if (input.allow_contact_discovery === false) {
    const { error: disconnectError } = await supabase.rpc(
      "disconnect_contact_discovery"
    );
    if (disconnectError) {
      throw new Error(
        `Failed to disconnect contact discovery: ${disconnectError.message}`
      );
    }
  }

  const updates: Database["public"]["Tables"]["profiles"]["Update"] = {
    updated_at: new Date().toISOString(),
  };

  if (input.attendance_visibility !== undefined) {
    updates.attendance_visibility = input.attendance_visibility;
  }
  if (input.allow_social_notifications !== undefined) {
    updates.allow_social_notifications = input.allow_social_notifications;
  }
  if (input.allow_social_recommendations !== undefined) {
    updates.allow_social_recommendations = input.allow_social_recommendations;
  }
  if (input.allow_contact_discovery === true) {
    updates.allow_contact_discovery = true;
    updates.contact_discovery_consented_at = new Date().toISOString();
  }

  const { data, error } = await supabase
    .from("profiles")
    .update(updates)
    .eq("id", user.id)
    .select(SOCIAL_PRIVACY_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to update social privacy settings.");
  }

  if (input.allow_contact_discovery === true && process.env.CONTACT_MATCH_PEPPER?.trim()) {
    const verifiedPhone = user.phone_confirmed_at && user.phone ? user.phone : null;
    const identifiers: Database["public"]["Tables"]["user_contact_identifiers"]["Insert"][] = [];
    const phoneHash = computePhoneHmac(verifiedPhone, DEFAULT_CONTACT_COUNTRY_CODE);
    const emailHash = computeEmailHmac(user.email ?? null);
    if (phoneHash) {
      identifiers.push({
        user_id: user.id,
        identifier_type: "phone",
        identifier_hash: phoneHash,
      });
    }
    if (emailHash) {
      identifiers.push({
        user_id: user.id,
        identifier_type: "email",
        identifier_hash: emailHash,
      });
    }
    if (identifiers.length > 0) {
      await supabase
        .from("user_contact_identifiers")
        .upsert(identifiers, {
          onConflict: "user_id,identifier_type,identifier_hash",
          ignoreDuplicates: true,
        });
    }
  }

  return mapPrivacyRow(data);
}

export async function optInAndRegisterOwnContactIdentifiers(input: {
  phone?: string | null;
  email?: string | null;
  defaultCountryCode?: string;
}): Promise<{
  registeredTypes: Array<"phone" | "email">;
  settings: SocialPrivacySettings;
}> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("Authentication required.");
  }

  const effectivePhone =
    input.phone !== undefined && input.phone !== null && input.phone.trim()
      ? input.phone
      : user.phone_confirmed_at && user.phone
        ? user.phone
        : null;
  const phoneHash = computePhoneHmac(
    effectivePhone,
    input.defaultCountryCode ?? DEFAULT_CONTACT_COUNTRY_CODE
  );
  const effectiveEmail =
    input.email !== undefined ? input.email : (user.email ?? null);
  const emailHash = computeEmailHmac(effectiveEmail);

  if (!phoneHash && !emailHash) {
    throw new Error(
      "Provide a valid phone number or email address to enable contact discovery."
    );
  }

  const nowIso = new Date().toISOString();
  const { data: profileData, error: profileError } = await supabase
    .from("profiles")
    .update({
      allow_contact_discovery: true,
      contact_discovery_consented_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", user.id)
    .select(SOCIAL_PRIVACY_COLUMNS)
    .single();

  if (profileError || !profileData) {
    throw new Error(
      profileError?.message ?? "Failed to save contact discovery consent."
    );
  }

  const identifiers: Database["public"]["Tables"]["user_contact_identifiers"]["Insert"][] =
    [];
  const registeredTypes: Array<"phone" | "email"> = [];

  if (phoneHash) {
    identifiers.push({
      user_id: user.id,
      identifier_type: "phone",
      identifier_hash: phoneHash,
    });
    registeredTypes.push("phone");
  }

  if (emailHash) {
    identifiers.push({
      user_id: user.id,
      identifier_type: "email",
      identifier_hash: emailHash,
    });
    registeredTypes.push("email");
  }

  const { error: upsertError } = await supabase
    .from("user_contact_identifiers")
    .upsert(identifiers, {
      onConflict: "user_id,identifier_type,identifier_hash",
      ignoreDuplicates: true,
    });

  if (upsertError) {
    throw new Error(
      `Failed to register contact identifiers: ${upsertError.message}`
    );
  }

  return {
    registeredTypes,
    settings: mapPrivacyRow(profileData),
  };
}

export async function syncUserContacts(
  rawContacts: ContactInputItem[],
  defaultCountryCode = DEFAULT_CONTACT_COUNTRY_CODE
): Promise<ContactSyncResult> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("Authentication required.");
  }

  if (!Array.isArray(rawContacts) || rawContacts.length === 0) {
    return {
      matchedCount: 0,
      submittedCount: 0,
      skippedCount: 0,
      connections: [],
    };
  }

  if (rawContacts.length > MAX_CONTACT_BATCH_SIZE) {
    throw new Error(
      `Please sync at most ${MAX_CONTACT_BATCH_SIZE} contacts at a time.`
    );
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("allow_contact_discovery")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    throw new Error(`Failed to verify contact discovery consent: ${profileError.message}`);
  }

  if (!profile?.allow_contact_discovery) {
    throw new Error(
      "Enable contact discovery opt-in before syncing your contacts."
    );
  }

  const batch = hashContactBatch(rawContacts, { defaultCountryCode });
  if (batch.hashes.length === 0) {
    return {
      matchedCount: 0,
      submittedCount: 0,
      skippedCount: batch.skippedCount,
      connections: [],
    };
  }

  const { data: matches, error: matchError } = await supabase.rpc(
    "match_user_contacts",
    {
      p_hmac_hashes: batch.hashes,
    }
  );

  if (matchError) {
    throw new Error(matchError.message || "Failed to match contacts.");
  }

  const connections: FriendAttendingSummary[] = (matches ?? []).map((row) => ({
    user_id: row.connected_user_id,
    display_name: row.display_name,
    username: row.username,
    avatar_url: row.avatar_url,
    source: normalizeConnectionSource(row.source),
  }));

  return {
    matchedCount: connections.length,
    submittedCount: batch.hashes.length,
    skippedCount: batch.skippedCount,
    connections,
  };
}

export async function disconnectContactDiscovery(): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("Authentication required.");
  }

  const { data, error } = await supabase.rpc("disconnect_contact_discovery");
  if (error) {
    throw new Error(
      `Failed to disconnect contact discovery: ${error.message}`
    );
  }

  return Boolean(data);
}

export async function getUserConnections(
  limit = 50
): Promise<FriendAttendingSummary[]> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return [];
  }

  const cappedLimit = Math.min(Math.max(limit, 1), 100);
  const { data: connections, error: connError } = await supabase
    .from("user_connections")
    .select("connected_user_id, source")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(cappedLimit);

  if (connError) {
    throw new Error(`Failed to fetch connections: ${connError.message}`);
  }

  if (!connections || connections.length === 0) {
    return [];
  }

  const connectedIds = connections.map((row) => row.connected_user_id);
  const { data: profiles, error: profileError } = await supabase
    .from("profiles")
    .select("id, display_name, username, avatar_url")
    .in("id", connectedIds);

  if (profileError) {
    throw new Error(`Failed to hydrate connections: ${profileError.message}`);
  }

  const profileMap = new Map(
    (profiles ?? []).map((profile) => [profile.id, profile])
  );

  return connections.map((row) => {
    const profile = profileMap.get(row.connected_user_id);
    return {
      user_id: row.connected_user_id,
      display_name: profile?.display_name ?? null,
      username: profile?.username ?? null,
      avatar_url: profile?.avatar_url ?? null,
      source: normalizeConnectionSource(row.source),
    };
  });
}

export async function getSocialAttendanceForEvents(
  viewerId: string | null | undefined,
  eventIds: string[]
): Promise<SocialAttendanceMap> {
  if (!viewerId || eventIds.length === 0) {
    return {};
  }

  const validIds = Array.from(
    new Set(eventIds.filter((id) => UUID_PATTERN.test(id)))
  ).slice(0, MAX_SOCIAL_EVENT_BATCH);

  if (validIds.length === 0) {
    return {};
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_social_attendance_for_events", {
    p_event_ids: validIds,
  });

  if (error || !data) {
    if (error) {
      console.error("[social-discovery] Failed to load social attendance:", error);
    }
    return {};
  }

  const result: SocialAttendanceMap = {};
  const seenPerEvent = new Map<string, Set<string>>();

  for (const row of data) {
    if (!row.event_id || !row.user_id) continue;

    let seenUsers = seenPerEvent.get(row.event_id);
    if (!seenUsers) {
      seenUsers = new Set<string>();
      seenPerEvent.set(row.event_id, seenUsers);
    }
    if (seenUsers.has(row.user_id)) continue;
    seenUsers.add(row.user_id);

    if (!result[row.event_id]) {
      result[row.event_id] = [];
    }

    result[row.event_id].push({
      user_id: row.user_id,
      display_name: row.display_name,
      username: row.username,
      avatar_url: row.avatar_url,
      source: normalizeConnectionSource(row.source),
    });
  }

  return result;
}

export async function dispatchFriendAttendingNotifications(params: {
  actorUserId: string;
  eventId: string;
}): Promise<FriendAttendingNotificationResult> {
  if (!params.actorUserId || !UUID_PATTERN.test(params.eventId)) {
    return { dispatchedCount: 0, eligibleRecipients: 0 };
  }

  try {
    const supabase = await createClient();
    const { data: recipients, error } = await supabase.rpc(
      "get_friend_attending_notification_recipients",
      {
        p_event_id: params.eventId,
      }
    );

    if (error || !recipients || recipients.length === 0) {
      if (error) {
        console.error(
          "[social-discovery] Failed to resolve friend-attending recipients:",
          error
        );
      }
      return { dispatchedCount: 0, eligibleRecipients: 0 };
    }

    const first = recipients[0];
    const actorName = first.actor_display_name || "Someone you know";
    const eventTitle = first.event_title;
    const recipientIds = recipients.map((row) => row.recipient_user_id);

    let dispatchedCount = 0;

    for (let i = 0; i < recipientIds.length; i += NOTIFICATION_CHUNK_SIZE) {
      const chunk = recipientIds.slice(i, i + NOTIFICATION_CHUNK_SIZE);
      const created = await dispatchVisualEventNotification({
        eventId: params.eventId,
        eventTitle,
        coverImage: first.event_cover_image,
        shortDescription: `${actorName} is attending ${eventTitle}.`,
        startAt: first.event_start_at,
        city: first.event_city,
        venueName: first.event_venue_name,
        actionUrl: `/events/${params.eventId}`,
        actionLabel: "View event",
        whyRecommended: "A friend is attending this event",
        recipientUserIds: chunk,
        dedupeKeyPrefix: `friend-attending-${params.eventId}-${params.actorUserId}`,
        priority: "normal",
        type: "friend_attending",
        category: "social",
        presentationFormat: "social",
      });
      dispatchedCount += created.length;
    }

    return {
      dispatchedCount,
      eligibleRecipients: recipientIds.length,
    };
  } catch (err) {
    console.error("[social-discovery] Friend-attending dispatch failed:", err);
    return { dispatchedCount: 0, eligibleRecipients: 0 };
  }
}
