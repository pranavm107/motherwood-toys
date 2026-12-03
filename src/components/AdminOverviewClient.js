"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Package,
  Image as ImageIcon,
  MessageSquare,
  Calendar,
  HardDrive,
  ArrowRight,
  AlertCircle,
  Loader2,
  Plus,
  RefreshCw,
} from "lucide-react";
import { PRODUCTS as OFFICIAL_PRODUCTS } from "@/data/products";
import { adminFetchJson } from "@/lib/adminFetch";

export default function AdminOverviewClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [overview, setOverview] = useState(null);
  const controllerRef = useRef(null);
  const seqRef = useRef(0);

  const loadOverview = useCallback(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const seq = ++seqRef.current;

    adminFetchJson("/api/admin/overview", {
      signal: controller.signal,
      timeoutMs: 10000,
    }).then((res) => {
      if (res.aborted || seq !== seqRef.current) return;

      if (res.unauthorized) {
        router.replace("/admin/login");
        return;
      }

      if (!res.ok) {
        setError(res.error || "Unable to load Appwrite overview.");
        setLoading(false);
        return;
      }

      setError("");
      setOverview(res.data);
      setLoading(false);
    });
  }, [router]);

  const handleRetry = () => {
    setLoading(true);
    setError("");
    loadOverview();
  };

  useEffect(() => {
    loadOverview();
    return () => {
      controllerRef.current?.abort();
    };
  }, [loadOverview]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-[#5C4E43]">
        <Loader2 className="h-4 w-4 animate-spin text-[#405B45]" />
        Loading live Appwrite data...
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#B86D4D]/30 bg-white p-5 text-sm text-[#B86D4D] sm:flex-row sm:items-center"
      >
        <div className="flex items-start gap-2.5">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
        <button
          type="button"
          onClick={handleRetry}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#405B45] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#324937]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    );
  }

  const stats = overview?.stats || {};
  const recentProducts = overview?.recentProducts || [];
  const isDegraded = Boolean(overview?.degraded);

  const cards = [
    {
      label: "Products in Appwrite",
      value: stats.totalProducts ?? "—",
      sub:
        stats.totalProducts === null || stats.totalProducts === undefined
          ? "Temporarily unavailable"
          : stats.publishedProducts !== null && stats.publishedProducts !== undefined
            ? `Products managed in your catalogue · ${stats.publishedProducts} published · ${stats.draftProducts} drafts`
            : "Products managed in your catalogue",
      icon: Package,
      href: "/admin/products",
    },
    {
      label: "Product Images",
      value: stats.productImages ?? "—",
      sub:
        stats.productImages === null || stats.productImages === undefined
          ? "Temporarily unavailable"
          : "Product images uploaded",
      icon: ImageIcon,
      href: "/admin/products",
    },
    {
      label: "Media Bucket Files",
      value: stats.mediaFiles ?? "—",
      sub:
        stats.mediaFiles === null || stats.mediaFiles === undefined
          ? "Temporarily unavailable"
          : "Files in your media library",
      icon: HardDrive,
      href: "/admin/products",
    },
    {
      label: "Enquiries",
      value: stats.enquiries ?? "—",
      sub:
        stats.enquiries === null || stats.enquiries === undefined
          ? "Temporarily unavailable"
          : "Customer enquiries received",
      icon: MessageSquare,
      href: null,
    },
    {
      label: "Workshops",
      value: stats.workshops ?? "—",
      sub:
        stats.workshops === null || stats.workshops === undefined
          ? "Temporarily unavailable"
          : "Workshops managed",
      icon: Calendar,
      href: null,
    },
  ];

  return (
    <div className="space-y-8">
      {isDegraded && (
        <div
          role="status"
          className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-[#C69A6B]/40 bg-[#FDF7EE] px-4 py-3 text-xs text-[#6B4E2E] sm:flex-row sm:items-center"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#B86D4D]" />
            <span>
              Some overview metrics could not be loaded right now. Showing
              available data.
            </span>
          </div>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#DFD4C4] bg-white px-3 py-1.5 text-xs font-semibold text-[#35251D] hover:bg-[#F8F5EF]"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#405B45]">
            Live Appwrite Overview
          </p>
          <h1 className="mt-1 font-serif text-3xl text-[#35251D]">
            MotherWood Dashboard
          </h1>
        </div>

        <Link
          href="/admin/products"
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#405B45] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#324937]"
        >
          <Plus className="h-4 w-4" />
          Manage Products
        </Link>
      </div>

      {/* Real Appwrite Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-[#E6DDD0] bg-white p-5 shadow-2xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#6B5A4E]">
                  {card.label}
                </span>
                <Icon className="h-4 w-4 text-[#405B45]" />
              </div>
              <p className="mt-3 font-serif text-3xl text-[#35251D]">
                {card.value}
              </p>
              <p className="mt-1 text-xs text-[#6B5A4E]">{card.sub}</p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Recent Appwrite Products */}
        <div className="min-w-0 rounded-2xl border border-[#E6DDD0] bg-white p-4 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-xl text-[#35251D]">
              Products in Appwrite
            </h2>
            <Link
              href="/admin/products"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#405B45] hover:underline"
            >
              Open Products
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentProducts.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-[#DFD4C4] bg-[#F8F5EF] p-6 text-center">
              <p className="text-sm font-medium text-[#35251D]">
                No products stored in Appwrite yet.
              </p>
              <p className="mt-1 text-xs text-[#6B5A4E]">
                Add products in Product Management or load them from the 8
                official catalogue templates.
              </p>
              <Link
                href="/admin/products"
                className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#405B45] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Add First Product
              </Link>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-[#F0E9DE]">
              {recentProducts.map((p) => (
                <li
                  key={p.$id}
                  className="flex flex-col gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="wrap-break-word font-medium text-[#35251D] sm:truncate">
                      {p.name}
                    </p>
                    <p className="wrap-break-word text-xs text-[#6B5A4E]">
                      {p.code} · {p.category}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 sm:justify-end sm:gap-3">
                    <span className="font-serif text-sm text-[#35251D]">
                      ₹{Number(p.price || 0).toLocaleString("en-IN")}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        p.isPublished
                          ? "bg-[#405B45]/15 text-[#405B45]"
                          : "bg-[#F0E9DE] text-[#6B5A4E]"
                      }`}
                    >
                      {p.isPublished ? "Published" : "Draft"}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Official Catalogue Reference */}
        <div className="min-w-0 rounded-2xl border border-[#E6DDD0] bg-white p-4 sm:p-6 lg:col-span-5">
          <h2 className="font-serif text-xl text-[#35251D]">
            Official 8-Product Catalogue
          </h2>
          <p className="mt-1 text-xs text-[#6B5A4E]">
            Verified baseline from MotherWoodCatalogue.pdf
          </p>

          <ul className="mt-4 space-y-2 text-xs">
            {OFFICIAL_PRODUCTS.map((item) => (
              <li
                key={item.code}
                className="flex items-center justify-between gap-2 rounded-xl bg-[#F8F5EF] px-3 py-2"
              >
                <span className="min-w-0 flex-1 wrap-break-word font-medium text-[#35251D]">
                  {item.code} · {item.name}
                </span>
                <span className="shrink-0 font-semibold text-[#405B45]">
                  {item.currency}
                  {item.price.toLocaleString("en-IN")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

