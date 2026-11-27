"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, LogOut, Lock, AlertCircle, Loader2 } from "lucide-react";

export default function AdminLoginClient() {
  const [checking, setChecking] = useState(true);
  const [sessionUser, setSessionUser] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/auth/session", { credentials: "same-origin" })
      .then(async (res) => {
        if (!active) return;
        if (res.ok) {
          const data = await res.json();
          if (data.ok && data.isAdmin) {
            setSessionUser(data.user);
          }
        }
      })
      .catch(() => {
        // Ignore initial check network errors
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || "Sign in failed.");
        return;
      }

      setSessionUser(data.user);
      setPassword("");
    } catch {
      setError("Network error while signing in.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setError("");
    setSubmitting(true);
    try {
      await fetch("/api/admin/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
      setSessionUser(null);
    } catch {
      setError("Unable to sign out right now.");
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="flex items-center justify-center py-12 text-sm text-[#5C4E43]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#405B45]" />
        Verifying administrator session...
      </div>
    );
  }

  if (sessionUser) {
    return (
      <div className="space-y-6">
        <div className="flex items-start gap-3 rounded-2xl border border-[#405B45]/25 bg-[#405B45]/10 p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#405B45]" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#35251D]">
              Administrator Session Active
            </p>
            <p className="mt-1 truncate text-sm text-[#4A3B32]">
              {sessionUser.name ? `${sessionUser.name} · ` : ""}
              {sessionUser.email}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <Link
            href="/"
            className="text-sm font-medium text-[#405B45] underline underline-offset-4 hover:text-[#35251D]"
          >
            Return to Website
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-full bg-[#35251D] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#4B362B] disabled:opacity-60"
          >
            <LogOut className="h-4 w-4" />
            {submitting ? "Signing out..." : "Sign Out"}
          </button>
        </div>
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

