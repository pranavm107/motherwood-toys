import { Suspense } from "react";
import AdminWorkshopEditorClient from "@/components/admin/workshops/AdminWorkshopEditorClient";

export const instant = false;

export const metadata = {
  title: "Edit Workshop",
};

export default async function EditWorkshopPage({ params }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-[#F3EDE3]" />}>
      <AdminWorkshopEditorClient mode="edit" workshopId={id} />
    </Suspense>
  );
}
