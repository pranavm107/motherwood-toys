"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
import { adminFetchJson } from "@/lib/adminFetch";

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
  const [openPathname, setOpenPathname] = useState(null);
  const drawerOpen = openPathname === pathname;

  const menuButtonRef = useRef(null);
  const closeButtonRef = useRef(null);
  const wasOpenRef = useRef(false);

  const closeDrawer = useCallback(() => {
    setOpenPathname(null);
  }, []);

  useEffect(() => {
    if (isLoginPage || initialUser) {
      return;
    }

    const controller = new AbortController();

    adminFetchJson("/api/admin/auth/session", {
      signal: controller.signal,
      timeoutMs: 10000,
    }).then((res) => {
      if (res.aborted) return;
      if (!res.ok || !res.data?.isAdmin) {
        router.replace("/admin/login");
        return;
      }
      setAdminUser(res.data.user);
      setChecking(false);
    });

    return () => {
      controller.abort();
    };
  }, [isLoginPage, initialUser, router]);

  useEffect(() => {
    if (!drawerOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        menuButtonRef.current?.focus();
      }
      return;
    }

    wasOpenRef.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusFrame = requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpenPathname(null);
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [drawerOpen]);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setOpenPathname(null);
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
                <Icon className="h-4 w-4 shrink-0" />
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
            aria-current={isCurrent ? "page" : undefined}
            className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
              isCurrent
                ? "bg-[#405B45] text-white shadow-2xs"
                : "text-[#35251D] hover:bg-[#F0E9DE]"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F8F5EF]">
      {/* Mobile Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-[#E6DDD0] bg-[#F8F5EF]/95 px-3 py-2.5 backdrop-blur-md sm:px-4 sm:py-3 lg:hidden">
        <Link href="/admin" className="flex min-w-0 flex-1 items-center gap-2.5">
          <Image
            src={SITE_CONFIG.logo}
            alt={SITE_CONFIG.name}
            width={34}
            height={34}
            className="h-8 w-8 shrink-0 rounded-lg border border-[#E6DDD0] bg-white object-contain p-0.5"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate font-serif text-base leading-tight text-[#35251D]">
              MotherWood Admin
            </p>
            <p className="truncate text-[10px] text-[#5C4E43]">
              {adminUser.email}
            </p>
          </div>
        </Link>
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setOpenPathname((prev) => (prev === pathname ? null : pathname))}
          aria-expanded={drawerOpen}
          aria-controls="admin-mobile-drawer"
          aria-label="Open admin navigation menu"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#DFD4C4] bg-white text-[#35251D] transition-colors hover:bg-[#F0E9DE]"
        >
          <Menu className="h-4 w-4" />
        </button>
      </header>

      {/* Mobile Slide-In Navigation Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#252821]/50 backdrop-blur-[1px] lg:hidden"
          onClick={closeDrawer}
          aria-hidden="true"
        />
      )}
      <div
        id="admin-mobile-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Admin Navigation"
        aria-hidden={!drawerOpen}
        className={`fixed inset-y-0 left-0 z-50 flex max-h-dvh w-72 max-w-[85vw] flex-col justify-between overflow-y-auto border-r border-[#E6DDD0] bg-white p-5 shadow-xl transition-transform duration-200 ease-out lg:hidden ${
          drawerOpen ? "translate-x-0" : "-translate-x-full pointer-events-none"
        }`}
      >
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-2 border-b border-[#E6DDD0] pb-4">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#405B45]">
                Admin Dashboard
              </p>
              <p className="mt-1 truncate text-sm font-semibold text-[#35251D]">
                {adminUser.name || "Administrator"}
              </p>
              <p className="truncate text-xs text-[#6B5A4E]">
                {adminUser.email}
              </p>
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={closeDrawer}
              aria-label="Close navigation menu"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#DFD4C4] bg-[#F8F5EF] text-[#35251D] transition-colors hover:bg-[#F0E9DE]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {renderNavLinks(closeDrawer)}
        </div>

        <div className="mt-6 space-y-2 border-t border-[#E6DDD0] pt-4">
          <Link
            href="/"
            onClick={closeDrawer}
            className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#405B45] transition-colors hover:bg-[#F0E9DE]"
          >
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            View Website
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#B86D4D] transition-colors hover:bg-[#F0E9DE] disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {signingOut ? "Signing Out..." : "Sign Out"}
          </button>
        </div>
      </div>

      <div className="mx-auto flex max-w-7xl">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-[#E6DDD0] bg-white/80 p-5 lg:flex lg:min-h-screen">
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
              disabled={signingOut}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#B86D4D] transition-colors hover:bg-[#F0E9DE] disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              {signingOut ? "Signing Out..." : "Sign Out"}
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
