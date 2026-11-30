import { Suspense } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import AdminShell from "@/components/AdminShell";
import { requireAdminSessionFromCookies } from "@/lib/appwrite/adminAuth";

export const metadata = {
  title: {
    default: "Admin Dashboard",
    template: "%s | MotherWood Admin",
  },
  robots: {
    index: false,
    follow: false,
  },
};

async function AdminAuthGate({ children }) {
  const headerStore = await headers();
  const pathname = headerStore.get("x-admin-pathname") || "";
  const cookieStore = await cookies();
  const auth = await requireAdminSessionFromCookies(cookieStore);

  if (pathname === "/admin/login") {
    if (auth.ok) {
      redirect("/admin");
    }
    return <AdminShell>{children}</AdminShell>;
  }

  if (!auth.ok) {
    redirect("/admin/login");
  }

  return <AdminShell initialUser={auth.user}>{children}</AdminShell>;
}

export default function AdminLayout({ children }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center px-4 text-sm text-[#5C4E43]">
          Verifying administrator access...
        </div>
      }
    >
      <AdminAuthGate>{children}</AdminAuthGate>
    </Suspense>
  );
}
