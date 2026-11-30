"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, AlertCircle, Loader2 } from "lucide-react";
import { submitAdminLogin } from "@/lib/adminLoginClient";

export function getSafeAdminRedirectPath(target) {
  if (typeof target !== "string") return "/admin";
  const trimmed = target.trim();
  if (
    !trimmed.startsWith("/admin") ||
    trimmed.startsWith("//") ||
    trimmed.includes("://") ||
    trimmed.includes("\\")
  ) {
    return "/admin";
  }
  return trimmed === "/admin/login" ? "/admin" : trimmed;
}

export default function AdminLoginClient() {
  const router = useRouter();
  const redirectingRef = useRef(false);

  const [checking, setChecking] = useState(true);
  const [redirecting, setRedirecting] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const redirectToAdmin = useCallback(
    (target = "/admin") => {
      if (redirectingRef.current) return;
      redirectingRef.current = true;
      setRedirecting(true);
      const safePath = getSafeAdminRedirectPath(target);
      router.replace(safePath);
      router.refresh();
    },
    [router]
  );

  useEffect(() => {
    let active = true;
    fetch("/api/admin/auth/session", { credentials: "same-origin" })
      .then(async (res) => {
        if (!active) return;
        if (res.ok) {
          const data = await res.json();
          if (data.ok && data.isAdmin) {
            redirectToAdmin("/admin");
            return;
          }
        }
        setChecking(false);
      })
      .catch(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [redirectToAdmin]);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (redirectingRef.current) return;
    setError("");
    setSubmitting(true);

    try {
      const result = await submitAdminLogin({ email, password });
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setPassword("");
      redirectToAdmin("/admin");
    } finally {
      setSubmitting(false);
    }
  };

  if (checking || redirecting) {
    return (
      <div className="flex items-center justify-center py-12 text-sm text-[#5C4E43]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#405B45]" />
        {redirecting
          ? "Redirecting to admin dashboard..."
          : "Verifying administrator session..."}
      </div>
    );
  }

  return (
    <form onSubmit={handleLogin} className="space-y-4">
      <div>
        <label
          htmlFor="admin-email"
          className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]"
        >
          Administrator Email
        </label>
        <input
          id="admin-email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="admin@motherwoodtoys.com"
          className="mt-1.5 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3.5 py-2.5 text-sm text-[#252821] outline-hidden transition-colors focus:border-[#405B45] focus:bg-white"
        />
      </div>

      <div>
        <label
          htmlFor="admin-password"
          className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]"
        >
          Password
        </label>
        <input
          id="admin-password"
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter your password"
          className="mt-1.5 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3.5 py-2.5 text-sm text-[#252821] outline-hidden transition-colors focus:border-[#405B45] focus:bg-white"
        />
      </div>

      {error && (
        <p role="alert" className="flex items-center gap-1.5 text-xs font-medium text-[#B86D4D]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#405B45] px-6 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#324937] disabled:opacity-60"
      >
        <Lock className="h-4 w-4" />
        {submitting ? "Signing in..." : "Sign In to Admin"}
      </button>
    </form>
  );
}
