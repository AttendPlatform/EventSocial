export const DEFAULT_SITE_URL = "https://eventsocial.co";

export const DEFAULT_SOCIAL_IMAGE = {
  url: "/icons/icon-512.png",
  width: 512,
  height: 512,
  alt: "EventSocial",
} as const;

/**
 * Returns the normalized canonical origin from NEXT_PUBLIC_SITE_URL or the default production URL.
 */
export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) {
    return DEFAULT_SITE_URL;
  }

  try {
    const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return DEFAULT_SITE_URL;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

/**
 * Returns the hostname of the configured canonical site URL.
 */
export function getSiteHost(): string {
  return new URL(getSiteUrl()).hostname;
}
