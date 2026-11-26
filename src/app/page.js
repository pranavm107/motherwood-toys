import { PRODUCTS } from "@/data/products";
import HeroSection from "@/components/HeroSection";
import CollectionShowcase from "@/components/CollectionShowcase";
import CustomCreationsSection from "@/components/CustomCreationsSection";
import InstagramSection from "@/components/InstagramSection";
import BrandSections from "@/components/BrandSections";

export default function Home() {
  return (
    <div>
      <HeroSection />
      <CollectionShowcase products={PRODUCTS} />
      <CustomCreationsSection />
      <InstagramSection />
      <BrandSections />
    </div>
  );
}
