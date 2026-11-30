"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import WorkshopRegistrationModal from "@/components/WorkshopRegistrationModal";

export default function WorkshopRegisterButton({
  workshop,
  initialBatchId = "",
  initialPricingOptionId = "",
  disabled = false,
  label = "Register Now",
  className = "",
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={
          className ||
          "inline-flex items-center justify-center rounded-full bg-[#405B45] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#324937] disabled:cursor-not-allowed disabled:bg-[#DFD4C4] disabled:text-[#6B5A4E]"
        }
      >
        {label}
      </button>

      {open && (
        <WorkshopRegistrationModal
          workshop={workshop}
          initialBatchId={initialBatchId}
          initialPricingOptionId={initialPricingOptionId}
          onClose={() => setOpen(false)}
          onSuccess={() => {
            router.refresh();
          }}
        />
      )}
    </>
  );
}

