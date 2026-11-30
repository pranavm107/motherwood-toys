import { Suspense } from "react";
import { DM_Serif_Display, DM_Sans } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import FloatingWhatsApp from "@/components/FloatingWhatsApp";
import AnnouncementBanner from "@/components/AnnouncementBanner";
import { SiteSettingsProvider } from "@/components/SiteSettingsProvider";
import { MotionProvider } from "@/components/MotionPrimitives";
import { SITE_CONFIG } from "@/config/site";
import { getCachedPublicSettings } from "@/lib/appwrite/cachedSettings";
import { getDefaultPublicSettings } from "@/lib/appwrite/settings";

async function loadSafePublicSettings() {
  try {
    return await getCachedPublicSettings();
  } catch {
    return getDefaultPublicSettings();
  }
}

const dmSerif = DM_Serif_Display({
  variable: "--font-dm-serif",
  subsets: ["latin"],
  weight: ["400"],
});

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export async function generateMetadata() {
  const settings = await loadSafePublicSettings();
  const title = settings.seo_title || `${SITE_CONFIG.name} | ${SITE_CONFIG.tagline}`;
  const description = settings.seo_description || SITE_CONFIG.description;
  const ogTitle = settings.og_title || `${SITE_CONFIG.name} — Handcrafted Wooden Toys`;
  const ogDescription = settings.og_description || description;

  return {
    metadataBase: new URL(
      process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"
    ),
    title: {
      default: title,
      template: `%s | ${settings.business_name || SITE_CONFIG.name}`,
    },
    description,
    openGraph: {
      title: ogTitle,
      description: ogDescription,
      images: [
        {
          url: SITE_CONFIG.logo,
          width: 1080,
          height: 1080,
          alt: `${settings.business_name || SITE_CONFIG.name} Official Logo`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: ogDescription,
      images: [SITE_CONFIG.logo],
    },
  };
}

export default async function RootLayout({ children }) {
  const settings = await loadSafePublicSettings();

  return (
    <html
      lang="en"
      className={`${dmSerif.variable} ${dmSans.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-[#F8F5EF] text-[#252821]">
        <SiteSettingsProvider initialSettings={settings}>
          <MotionProvider>
            <AnnouncementBanner />
            <Navbar />
            <main className="flex-1">{children}</main>
            <Footer />
            <Suspense fallback={null}>
              <FloatingWhatsApp />
            </Suspense>
          </MotionProvider>
        </SiteSettingsProvider>
      </body>
    </html>
  );
}
