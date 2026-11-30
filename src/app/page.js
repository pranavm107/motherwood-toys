import { Suspense } from "react";
import { PRODUCTS } from "@/data/products";
import HeroSection from "@/components/HeroSection";
import CollectionShowcase from "@/components/CollectionShowcase";
import CustomCreationsSection from "@/components/CustomCreationsSection";
import InstagramSection from "@/components/InstagramSection";
import BrandSections from "@/components/BrandSections";
import {
  getCachedPublicInstagramPosts,
  getCachedPublicWorkshops,
} from "@/lib/appwrite/cachedPublic";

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
      <CollectionShowcase products={PRODUCTS} />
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
