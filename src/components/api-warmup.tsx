"use client";

import { useEffect } from "react";

export default function ApiWarmup() {
  useEffect(() => {
    // Start the API while the visitor reads the landing page.
    void fetch("/api/health", { cache: "no-store", credentials: "omit" })
      .catch(() => undefined);
  }, []);
  return null;
}
