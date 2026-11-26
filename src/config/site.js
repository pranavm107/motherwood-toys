export const SITE_CONFIG = {
  name: "MotherWood Toys",
  tagline: "Where Dreams Take Shape",
  founder: "Bharathi",
  logo: "/brand/logo.png",
  cataloguePdf: "/catalogue/MotherWoodCatalogue.pdf",
  catalogueFileName: "MotherWoodCatalogue.pdf",
  whatsappNumber: process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "918754674344",
  whatsappDisplay: "+91 87546 74344",
  instagramUrl: "https://www.instagram.com/motherwood_toys/",
  instagramHandle: "@motherwood_toys",
  githubUrl: "https://github.com/pranavm107/motherwood-toys",
  description:
    "Thoughtfully handcrafted wooden toys that inspire movement, creativity and meaningful play. Montessori-inspired swings, play gyms, balance beams, custom creations, and woodworking workshops.",
};

export {
  getWhatsAppUrl,
  getProductEnquiryUrl,
  getProductEnquiryUrl as getWhatsAppEnquiryUrl,
  getCustomDesignEnquiryUrl,
  getInstitutionalEnquiryUrl,
  getWorkshopEnquiryUrl,
  trackWhatsAppEnquiry,
} from "@/lib/whatsapp";
