import Link from "next/link";
import { ArrowLeft, ShieldCheck, Lock, HardDrive, KeyRound, Clock, UserCheck, Mail } from "lucide-react";
import { SITE_CONFIG } from "@/config/site";
import { getCachedPublicSettings } from "@/lib/appwrite/cachedSettings";
import { getDefaultPublicSettings } from "@/lib/appwrite/settings";

// Update this date whenever the Privacy Policy content is revised.
const LAST_UPDATED = "November 28, 2026";

export const metadata = {
  title: "Privacy Policy",
  description:
    "Privacy Policy for MotherWood Toys and the MotherWood Backups service, explaining how website data and encrypted Google Drive backups are handled.",
};

function buildWhatsAppHref(settings) {
  const raw = settings?.whatsapp_number || SITE_CONFIG.whatsappNumber;
  const digits = String(raw || "").replace(/\D/g, "");
  const message = encodeURIComponent(
    "Hello MotherWood Toys! I have a question regarding your Privacy Policy."
  );
  return `https://wa.me/${digits}?text=${message}`;
}

export default async function PrivacyPolicyPage() {
  let settings;
  try {
    settings = await getCachedPublicSettings();
  } catch {
    settings = getDefaultPublicSettings();
  }
  const brandName = settings.business_name || SITE_CONFIG.name;
  const phoneDisplay = settings.business_phone || SITE_CONFIG.whatsappDisplay;
  const email = settings.business_email || "";
  const address = settings.business_address || "";
  const location = settings.business_location || "";
  const instagramUrl = settings.instagram_url || SITE_CONFIG.instagramUrl;
  const whatsappUrl = buildWhatsAppHref(settings);

  return (
    <div className="bg-[#F8F5EF] text-[#252821]">
      <div className="mx-auto max-w-4xl px-4 pb-20 pt-10 sm:px-6 sm:pt-14 lg:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#6F5A4B] transition-colors hover:text-[#35251D]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Home
        </Link>

        <header className="mt-6 border-b border-[#E6DDD0] pb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#C69A6B]">
            {brandName}
          </p>
          <h1 className="mt-2 font-serif text-3xl text-[#35251D] sm:text-4xl lg:text-5xl">
            Privacy Policy
          </h1>
          <p className="mt-3 text-sm text-[#6F5A4B]">
            Last updated: <time dateTime="2026-11-28">{LAST_UPDATED}</time>
          </p>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#56453A]">
            This Privacy Policy explains how {brandName} handles information on
            our public website and through our internal{" "}
            <strong className="font-semibold text-[#35251D]">
              MotherWood Backups
            </strong>{" "}
            service used to safeguard store records and media assets.
          </p>
        </header>

        <div className="mt-10 space-y-6">
          {/* 1. MotherWood Backups Service */}
          <section className="rounded-2xl border border-[#E6DDD0] bg-white p-6 shadow-xs sm:p-8">
            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3ECE1] text-[#405B45]">
                <HardDrive className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-serif text-xl text-[#35251D] sm:text-2xl">
                  1. MotherWood Backups Service &amp; Purpose
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#56453A] sm:text-base">
                  MotherWood Backups is an automated backup service operated for{" "}
                  {brandName}. Its purpose is to create encrypted backups of the{" "}
                  {brandName} Appwrite database (including product catalogue
                  data, enquiries, workshop records, and site settings) and
                  associated media files, and to store those backup archives in
                  a designated Google Drive backup folder for disaster recovery
                  and operational continuity.
                </p>
              </div>
            </div>
          </section>

          {/* 2. Google OAuth & drive.file Scope */}
          <section className="rounded-2xl border border-[#E6DDD0] bg-white p-6 shadow-xs sm:p-8">
            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3ECE1] text-[#405B45]">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-serif text-xl text-[#35251D] sm:text-2xl">
                  2. Google OAuth Authorization &amp; Scope
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#56453A] sm:text-base">
                  To upload and manage backup archives in Google Drive,
                  MotherWood Backups uses Google OAuth 2.0 to authorize access
                  to the designated Google account. The integration requests the{" "}
                  <code className="rounded bg-[#F3ECE1] px-1.5 py-0.5 text-xs font-medium text-[#35251D]">
                    drive.file
                  </code>{" "}
                  scope, which restricts access to files and folders created or
                  explicitly opened by the application rather than granting
                  broad access to unrelated files in Google Drive.
                </p>
              </div>
            </div>
          </section>

          {/* 3. Encryption & Data Storage */}
          <section className="rounded-2xl border border-[#E6DDD0] bg-white p-6 shadow-xs sm:p-8">
            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3ECE1] text-[#405B45]">
                <Lock className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-serif text-xl text-[#35251D] sm:text-2xl">
                  3. Encryption, Storage &amp; Data Sharing
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#56453A] sm:text-base">
                  Before any backup archive leaves the backup runner, it is
                  compressed and encrypted using{" "}
                  <strong className="font-semibold text-[#35251D]">
                    AES-256-GCM
                  </strong>{" "}
                  authenticated encryption. Only encrypted archives are uploaded
                  to the designated Google Drive backup folder.
                </p>
                <p className="mt-3 text-sm leading-relaxed text-[#56453A] sm:text-base">
                  Google Drive is used strictly to store these encrypted backup
                  archives. {brandName} does not sell backup contents or
                  intentionally share them with advertisers or unrelated third
                  parties.
                </p>
              </div>
            </div>
          </section>

          {/* 4. Credential & Key Protection */}
          <section className="rounded-2xl border border-[#E6DDD0] bg-white p-6 shadow-xs sm:p-8">
            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3ECE1] text-[#405B45]">
                <KeyRound className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-serif text-xl text-[#35251D] sm:text-2xl">
                  4. Credential &amp; Encryption Key Protection
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#56453A] sm:text-base">
                  Google OAuth credentials, refresh tokens, Appwrite API keys,
                  and the backup encryption key are stored in protected server
                  environment variables or GitHub Actions secrets. They are not
                  embedded in or exposed through the public website client
                  code.
                </p>
              </div>
            </div>
          </section>

          {/* 5. Backup Retention Policy */}
          <section className="rounded-2xl border border-[#E6DDD0] bg-white p-6 shadow-xs sm:p-8">
            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3ECE1] text-[#405B45]">
                <Clock className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-serif text-xl text-[#35251D] sm:text-2xl">
                  5. Backup Retention Policy
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#56453A] sm:text-base">
                  Backup archives are maintained according to the configured
                  retention process:
                </p>
                <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#56453A] sm:text-base">
                  <li>Up to 30 daily backup archives.</li>
                  <li>Up to 12 monthly backup archives.</li>
                </ul>
                <p className="mt-3 text-sm leading-relaxed text-[#56453A] sm:text-base">
                  Older archives beyond these limits are pruned by the
                  configured retention process when backups run.
                </p>
              </div>
            </div>
          </section>

          {/* 6. Revoking Google Drive Access */}
          <section className="rounded-2xl border border-[#E6DDD0] bg-white p-6 shadow-xs sm:p-8">
            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3ECE1] text-[#405B45]">
                <UserCheck className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-serif text-xl text-[#35251D] sm:text-2xl">
                  6. Revoking Google Account Access
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#56453A] sm:text-base">
                  The Google Account owner can revoke MotherWood Backups&apos;
                  access to Google Drive at any time through their Google
                  Account security settings under{" "}
                  <strong className="font-semibold text-[#35251D]">
                    Third-party apps &amp; services
                  </strong>{" "}
                  (Google Account &rarr; Security &rarr; Your connections to
                  third-party apps &amp; services). Revoking access stops
                  subsequent automated uploads to Google Drive until
                  re-authorized.
                </p>
              </div>
            </div>
          </section>

          {/* 7. Contact Information */}
          <section className="rounded-2xl border border-[#E6DDD0] bg-white p-6 shadow-xs sm:p-8">
            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3ECE1] text-[#405B45]">
                <Mail className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-serif text-xl text-[#35251D] sm:text-2xl">
                  7. Contact Us
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#56453A] sm:text-base">
                  If you have questions about this Privacy Policy or how{" "}
                  {brandName} handles enquiries and backups, you can reach us
                  using our published contact channels:
                </p>
                <div className="mt-4 space-y-2 text-sm text-[#35251D]">
                  {phoneDisplay && (
                    <p>
                      <span className="font-semibold">WhatsApp:</span>{" "}
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-[#405B45] underline decoration-[#C69A6B]/70 underline-offset-4 hover:text-[#324937]"
                      >
                        {phoneDisplay}
                      </a>
                    </p>
                  )}
                  {email && (
                    <p>
                      <span className="font-semibold">Email:</span>{" "}
                      <a
                        href={`mailto:${email}`}
                        className="font-medium text-[#405B45] underline decoration-[#C69A6B]/70 underline-offset-4 hover:text-[#324937]"
                      >
                        {email}
                      </a>
                    </p>
                  )}
                  {instagramUrl && (
                    <p>
                      <span className="font-semibold">Instagram:</span>{" "}
                      <a
                        href={instagramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-[#405B45] underline decoration-[#C69A6B]/70 underline-offset-4 hover:text-[#324937]"
                      >
                        {SITE_CONFIG.instagramHandle}
                      </a>
                    </p>
                  )}
                  {(address || location) && (
                    <p className="text-[#56453A]">
                      <span className="font-semibold text-[#35251D]">
                        Location:
                      </span>{" "}
                      {[address, location].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

