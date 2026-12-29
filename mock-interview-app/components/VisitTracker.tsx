"use client";

import { useEffect } from "react";

const KEY = "mock-interview.visitor";

/** Counts this page load for the daily visitor numbers. Never gets in the visitor's way if it fails. */
export default function VisitTracker() {
  useEffect(() => {
    try {
      let device = localStorage.getItem(KEY);
      if (!device) {
        device = crypto.randomUUID();
        localStorage.setItem(KEY, device);
      }
      fetch("/api/visit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Storage is blocked: don't count this visit.
    }
  }, []);
  return null;
}
