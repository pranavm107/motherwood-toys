import { Suspense } from "react";
import { PRODUCTS } from "@/data/products";
import HeroSection from "@/components/HeroSection";
import CollectionShowcase from "@/components/CollectionShowcase";
import CustomCreationsSection from "@/components/CustomCreationsSection";
import InstagramSection from "@/components/InstagramSection";
import BrandSections from "@/components/BrandSections";
import { logger, sanitizeError } from "@/lib/logger";
import { resolvePublicCatalogueState } from "@/lib/productPresentation";
import {
  getCachedPublicInstagramPosts,
  getCachedPublishedProducts,
  getCachedPublicWorkshops,
} from "@/lib/appwrite/cachedPublic";

async function CollectionShowcaseServer() {
  const { status, products, isFallback } = await resolvePublicCatalogueState({
    fetchProducts: () => getCachedPublishedProducts(),
    fallbackProducts: PRODUCTS,
    onError: (error, errorKind) => {
      logger.warn("public.products.read_failed", {
        service: "motherwood-web",
        operation: "CollectionShowcaseServer",
        outcome: process.env.NODE_ENV === "production" ? "unavailable" : "fallback",
        errorKind,
        ...sanitizeError(error),
      });
    },
  });
  return (
    <CollectionShowcase
      products={products}
      isFallback={isFallback}
      catalogueStatus={status}
    />
  );
}

async function InstagramSectionServer() {
  let posts = [];
  try {
    posts = await getCachedPublicInstagramPosts();
  } catch {
    posts = [];
  }
  return <InstagramSection initialPosts={posts} />;
}

async function BrandSectionsServer() {
  let workshops = [];
  try {
    workshops = await getCachedPublicWorkshops();
  } catch {
    workshops = [];
  }
  return <BrandSections initialWorkshops={workshops} />;
}

export default function Home() {
  return (
    <div>
      <HeroSection />
      <Suspense fallback={<CollectionShowcase products={[]} />}>
        <CollectionShowcaseServer />
      </Suspense>
      <CustomCreationsSection />
      <Suspense fallback={<InstagramSection initialPosts={[]} />}>
        <InstagramSectionServer />
      </Suspense>
      <Suspense fallback={<BrandSections initialWorkshops={[]} />}>
        <BrandSectionsServer />
      </Suspense>
    </div>
  );
}
