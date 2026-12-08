import type { Metadata } from "next";
import DiscoverHub from "@/components/discover/DiscoverHub";
import {
  getActiveBannersForPlacement,
  getActiveFeaturedEvents,
} from "@/services/promotions.service";
import { DEFAULT_SOCIAL_IMAGE, getSiteUrl } from "@/lib/site";

const discoverUrl = `${getSiteUrl()}/discover`;

export const metadata: Metadata = {
  title: "Discover Events | EventSocial",
  description:
    "Explore events, find experiences worth showing up for, and discover communities on EventSocial.",
  alternates: {
    canonical: discoverUrl,
  },
  openGraph: {
    type: "website",
    siteName: "EventSocial",
    title: "Discover Events | EventSocial",
    description:
      "Explore events, find experiences worth showing up for, and discover communities on EventSocial.",
    url: discoverUrl,
    images: [DEFAULT_SOCIAL_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: "Discover Events | EventSocial",
    description:
      "Explore events, find experiences worth showing up for, and discover communities on EventSocial.",
    images: [DEFAULT_SOCIAL_IMAGE.url],
  },
};

export default async function DiscoverPage() {
  const [featuredEvents, discoverBanners] = await Promise.all([
    getActiveFeaturedEvents("discover"),
    getActiveBannersForPlacement("discover"),
  ]);

  return (
    <DiscoverHub
      initialFeaturedEvents={featuredEvents}
      initialBanners={discoverBanners}
    />
  );
}
