"use client";

import { createContext, useContext } from "react";
import { SITE_CONFIG } from "@/config/site";

const SiteSettingsContext = createContext(null);

export function SiteSettingsProvider({ initialSettings, children }) {
  return (
    <SiteSettingsContext.Provider value={initialSettings || {}}>
      {children}
    </SiteSettingsContext.Provider>
  );
}

export function useSiteSettings() {
  const ctx = useContext(SiteSettingsContext);
  return ctx || {};
}

export function getDynamicWhatsAppUrl(settings, message) {
  const raw = settings?.whatsapp_number || SITE_CONFIG.whatsappNumber;
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return null;
  const encoded = encodeURIComponent(
    message ||
      "Hello MotherWood Toys! I would like to know more about your handcrafted wooden toys."
  );
  return `https://wa.me/${digits}?text=${encoded}`;
}

