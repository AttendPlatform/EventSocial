import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/navigation/app-shell";
import { AuthProvider, NotificationProvider } from "@/components/providers";
import { ThemeProvider } from "@/components/theme/theme-provider";
import "./globals.css";
import GoogleAnalytics from "@/components/analytics/google-analytics";
import { Toaster } from "@/components/ui/toast";
import { DEFAULT_SOCIAL_IMAGE, getSiteUrl } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: "EventSocial | Discover. Create. Share.",
  description:
    "Discover events, connect with communities, create experiences, and share what matters.",
  applicationName: "EventSocial",
  openGraph: {
    type: "website",
    siteName: "EventSocial",
    title: "EventSocial | Discover. Create. Share.",
    description:
      "Discover events, connect with communities, create experiences, and share what matters.",
    images: [DEFAULT_SOCIAL_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: "EventSocial | Discover. Create. Share.",
    description:
      "Discover events, connect with communities, create experiences, and share what matters.",
    images: [DEFAULT_SOCIAL_IMAGE.url],
  },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/favicon.png", type: "image/png", sizes: "32x32" },
      { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#7C3AED",
};

const themeBootstrap = `(function(){try{var raw=localStorage.getItem("eventsocial-theme");var t=raw==="light"||raw==="dark"||raw==="system"?raw:"system";var d=t==="dark"||(t==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light";r.dataset.theme=t;}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body className="antialiased">
        <GoogleAnalytics />
        <ThemeProvider>
          <AuthProvider>
            <NotificationProvider>
              <AppShell>{children}</AppShell>
            </NotificationProvider>
          </AuthProvider>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
