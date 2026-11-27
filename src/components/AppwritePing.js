"use client";

import { useEffect } from "react";
import { client } from "@/lib/appwrite";

let hasPinged = false;

export default function AppwritePing() {
  useEffect(() => {
    if (hasPinged) return;
    hasPinged = true;
    client.ping().catch(() => {
      // Non-blocking startup verification ping
    });
  }, []);

  return null;
}

