import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_SOCIAL_IMAGE, getSiteUrl } from "@/lib/site";

type CampaignLayoutProps = {
  children: React.ReactNode;
};

type CampaignMetadataProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: CampaignMetadataProps): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createClient();

  const { data: campaign } = await supabase
    .from("campaigns")
    .select("id, title, description, event_id")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();

  if (!campaign) {
    return {
      title: "Campaign | EventSocial",
      description:
        "Discover event campaigns and create a version to share with your community on EventSocial.",
    };
  }

  const { data: template } = await supabase
    .from("campaign_templates")
    .select("asset_url")
    .eq("campaign_id", campaign.id)
    .eq("is_active", true)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  let imageUrl = template?.asset_url?.trim() || null;

  if (!imageUrl && campaign.event_id) {
    const { data: event } = await supabase
      .from("events")
      .select("cover_image")
      .eq("id", campaign.event_id)
      .maybeSingle();

    imageUrl = event?.cover_image?.trim() || null;
  }

  const title = `${campaign.title} | EventSocial`;
  const description =
    campaign.description?.trim() ||
    `Create and share your version of ${campaign.title} on EventSocial.`;
  const url = `${getSiteUrl()}/campaign/${encodeURIComponent(slug)}`;
  const images = imageUrl
    ? [{ url: imageUrl, alt: campaign.title }]
    : [DEFAULT_SOCIAL_IMAGE];

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: "EventSocial",
      title: campaign.title,
      description,
      url,
      images,
    },
    twitter: {
      card: imageUrl ? "summary_large_image" : "summary",
      title: campaign.title,
      description,
      images: imageUrl ? [imageUrl] : [DEFAULT_SOCIAL_IMAGE.url],
    },
  };
}

export default function CampaignLayout({ children }: CampaignLayoutProps) {
  return children;
}
