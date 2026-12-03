import { Suspense } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import FloatingWhatsApp from "@/components/FloatingWhatsApp";
import AnnouncementBanner from "@/components/AnnouncementBanner";
import { PRODUCTS } from "@/data/products";
import { logger, sanitizeError } from "@/lib/logger";
import { resolvePublicCatalogueState } from "@/lib/productPresentation";
import { getCachedPublishedProducts } from "@/lib/appwrite/cachedPublic";

async function FooterServer() {
  const { status, products } = await resolvePublicCatalogueState({
    fetchProducts: () => getCachedPublishedProducts(),
    fallbackProducts: PRODUCTS,
    onError: (error, errorKind) => {
      logger.warn("public.footer_products.read_failed", {
        service: "motherwood-web",
        operation: "FooterServer",
        outcome: process.env.NODE_ENV === "production" ? "unavailable" : "fallback",
        errorKind,
        ...sanitizeError(error),
      });
    },
  });
  return (
    <Footer
      products={products}
      isUnavailable={
        status === "timeout" ||
        status === "connectivity_error" ||
        status === "data_error"
      }
    />
  );
}

export default function PublicLayout({ children }) {
  return (
    <>
      <AnnouncementBanner />
      <Navbar />
      <main className="flex-1">{children}</main>
      <Suspense fallback={<Footer products={[]} />}>
        <FooterServer />
      </Suspense>
      <Suspense fallback={null}>
        <FloatingWhatsApp />
      </Suspense>
    </>
  );
}

