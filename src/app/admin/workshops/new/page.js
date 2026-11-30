import { Suspense } from "react";
import AdminWorkshopEditorClient from "@/components/admin/workshops/AdminWorkshopEditorClient";

export const instant = false;

export const metadata = {
  title: "New Workshop",
};

export default function NewWorkshopPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-[#F3EDE3]" />}>
      <AdminWorkshopEditorClient mode="create" />
    </Suspense>
  );
}
