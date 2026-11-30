"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Package,
  MessageSquare,
  Calendar,
  Settings,
  LogOut,
  ExternalLink,
  Menu,
  X,
  Loader2,
} from "lucide-react";
import InstagramIcon from "@/components/InstagramIcon";
import { SITE_CONFIG } from "@/config/site";
import { performAdminSignOut } from "@/lib/adminLogoutClient";

const NAV_ITEMS = [
  { label: "Overview", href: "/admin", icon: LayoutDashboard, active: true },
  { label: "Products", href: "/admin/products", icon: Package, active: true },
  { label: "Enquiries", href: "/admin/enquiries", icon: MessageSquare, active: true },
  { label: "Workshops", href: "/admin/workshops", icon: Calendar, active: true },
  { label: "Instagram", href: "/admin/instagram", icon: InstagramIcon, active: true },
  { label: "Settings", href: "/admin/settings", icon: Settings, active: true },
];

export default function AdminShell({ children, initialUser = null }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginPage = pathname === "/admin/login";

  const [checking, setChecking] = useState(!isLoginPage && !initialUser);
  const [adminUser, setAdminUser] = useState(initialUser);
  const [signingOut, setSigningOut] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (isLoginPage || initialUser) {
      return;
    }

    let active = true;

    fetch("/api/admin/auth/session", { credentials: "same-origin" })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          router.replace("/admin/login");
          return;
        }
        const data = await res.json();
        if (!data.ok || !data.isAdmin) {
          router.replace("/admin/login");
          return;
        }
        setAdminUser(data.user);
        setChecking(false);
      })
      .catch(() => {
        if (active) router.replace("/admin/login");
      });

    return () => {
      active = false;
    };
  }, [isLoginPage, initialUser, router]);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    await performAdminSignOut({
      onClearUser: () => setAdminUser(null),
      onRedirect: (target) => {
        router.replace(target);
        router.refresh();
      },
    });
  };

  if (isLoginPage) {
    return children;
  }

  if (checking || !adminUser) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-sm text-[#5C4E43]">
        <Loader2 className="h-6 w-6 animate-spin text-[#405B45]" />
        <p>Verifying administrator access...</p>
      </div>
    );
  }

  const renderNavLinks = (onNavigate) => (
    <nav aria-label="Admin Navigation" className="space-y-1">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isCurrent =
          item.active &&
          (item.href === "/admin"
            ? pathname === "/admin"
            : pathname === item.href || pathname.startsWith(`${item.href}/`));

        if (!item.active) {
          return (
            <div
              key={item.label}
              className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm text-[#8C7A6B]"
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4" />
                {item.label}
              </span>
              <span className="rounded-full bg-[#F0E9DE] px-2 py-0.5 text-[10px] font-medium text-[#6B5A4E]">
                Soon
              </span>
            </div>
          );
        }

        return (
          <Link
            key={item.label}
            href={item.href}
            onClick={onNavigate}
            className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
              isCurrent
                ? "bg-[#405B45] text-white shadow-2xs"
                : "text-[#35251D] hover:bg-[#F0E9DE]"
            }`}
          >
            <Icon className="h-4 w-4" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#F8F5EF]">
      {/* Mobile Top Bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E6DDD0] bg-[#F8F5EF]/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <Link href="/admin" className="flex items-center gap-2.5">
          <Image
            src={SITE_CONFIG.logo}
            alt={SITE_CONFIG.name}
            width={34}
            height={34}
            className="h-8 w-8 rounded-lg border border-[#E6DDD0] bg-white object-contain p-0.5"
          />
          <div>
            <p className="font-serif text-base text-[#35251D]">MotherWood Admin</p>
            <p className="text-[10px] text-[#5C4E43]">{adminUser.email}</p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen((prev) => !prev)}
          aria-label="Toggle admin menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#DFD4C4] bg-white text-[#35251D]"
        >
          {drawerOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="border-b border-[#E6DDD0] bg-white px-4 py-4 lg:hidden">
          {renderNavLinks(() => setDrawerOpen(false))}
          <div className="mt-4 flex items-center justify-between border-t border-[#E6DDD0] pt-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#405B45]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              View Website
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#35251D] px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      )}

      <div className="mx-auto flex max-w-7xl">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-[#E6DDD0] bg-white/80 p-5 lg:flex lg:min-h-[calc(100vh-4rem)]">
          <div className="space-y-6">
            <div className="border-b border-[#E6DDD0] pb-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#405B45]">
                Admin Dashboard
              </p>
              <p className="mt-1 truncate text-sm font-semibold text-[#35251D]">
                {adminUser.name || "Administrator"}
              </p>
              <p className="truncate text-xs text-[#6B5A4E]">{adminUser.email}</p>
            </div>

            {renderNavLinks(undefined)}
          </div>

          <div className="space-y-2 border-t border-[#E6DDD0] pt-4">
            <Link
              href="/"
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#405B45] transition-colors hover:bg-[#F0E9DE]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              View Live Website
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#B86D4D] transition-colors hover:bg-[#F0E9DE]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <div className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</div>
      </div>
    </div>
  );
}
