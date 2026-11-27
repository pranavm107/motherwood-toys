"use client";

import { useSiteSettings } from "@/components/SiteSettingsProvider";

export default function AnnouncementBanner() {
  const settings = useSiteSettings();

  if (!settings?.announcement_enabled || !settings?.announcement_text) {
    return null;
  }

  return (
    <div className="bg-[#405B45] px-4 py-2 text-center text-xs font-medium text-[#F8F5EF] sm:text-sm">
      <p className="mx-auto max-w-7xl">{settings.announcement_text}</p>
    </div>
  );
}

