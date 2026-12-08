export function safeAuthRedirect(
  value: string | null | undefined,
  fallback = "/"
) {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(value, "https://eventsocial.local");

    if (
      parsed.origin !== "https://eventsocial.local" ||
      parsed.pathname.startsWith("//")
    ) {
      return fallback;
    }

    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
