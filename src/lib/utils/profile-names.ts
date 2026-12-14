export interface ProfileNameSource {
  display_name?: string | null;
  full_name?: string | null;
  name?: string | null;
  username?: string | null;
}

export interface UserMetadataNameSource {
  email?: string | null;
  user_metadata?: {
    display_name?: string | null;
    full_name?: string | null;
    name?: string | null;
  } | null;
}

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function getPublicDisplayName(
  profile?: ProfileNameSource | null,
  user?: UserMetadataNameSource | null,
  fallback = "EventSocial member"
): string {
  const displayName =
    cleanText(profile?.display_name) ||
    cleanText(user?.user_metadata?.display_name);
  if (displayName) return displayName;

  const fullName =
    cleanText(profile?.full_name) ||
    cleanText(profile?.name) ||
    cleanText(user?.user_metadata?.full_name) ||
    cleanText(user?.user_metadata?.name);
  if (fullName) return fullName;

  const username = cleanText(profile?.username).replace(/^@/, "");
  if (username) return `@${username}`;

  const emailPrefix = cleanText(user?.email).split("@")[0]?.trim();
  if (emailPrefix) return emailPrefix;

  return fallback;
}

export function getOfficialFullName(
  profile?: ProfileNameSource | null,
  user?: UserMetadataNameSource | null,
  fallback = ""
): string {
  const fullName =
    cleanText(profile?.full_name) ||
    cleanText(profile?.name) ||
    cleanText(user?.user_metadata?.full_name) ||
    cleanText(user?.user_metadata?.name);
  if (fullName) return fullName;

  const displayName =
    cleanText(profile?.display_name) ||
    cleanText(user?.user_metadata?.display_name);
  if (displayName) return displayName;

  return fallback;
}
