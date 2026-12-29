"use client";

import { useEffect } from "react";
import { GA_ID } from "@/lib/analytics";

/** Where analytics cookies need consent first (EEA, UK, Switzerland). */
const CONSENT_REGIONS =
  "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH".split(" ");

/**
 * Loads Google Analytics on the deployed site only. There is no consent banner, so ad features are off everywhere
 * and no analytics cookies are set in CONSENT_REGIONS.
 */
export default function GoogleAnalytics() {
  useEffect(() => {
    const local = /^(localhost|127\.|192\.168\.|10\.|\[::1\])/.test(location.hostname);
    // Share links keep the report id, or the encrypted report itself, after the #: never load Google there.
    const sharedReport = /^#[sr]=/.test(location.hash);
    if (process.env.NODE_ENV !== "production" || local || sharedReport || document.getElementById("ga-script")) return;

    const w = window as unknown as { dataLayer?: unknown[] };
    const layer = (w.dataLayer ??= []);
    // Google's tag only reads `arguments` objects, not arrays.
    const gtag: (...args: unknown[]) => void = function () {
      // eslint-disable-next-line prefer-rest-params
      layer.push(arguments);
    };
    const ads = { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" };
    gtag("consent", "default", { ...ads, analytics_storage: "granted" });
    gtag("consent", "default", { ...ads, analytics_storage: "denied", region: CONSENT_REGIONS });
    gtag("js", new Date());
    gtag("config", GA_ID, { page_location: location.origin + location.pathname + location.search, allow_google_signals: false });

    const script = document.createElement("script");
    script.id = "ga-script";
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
    document.head.append(script);
  }, []);
  return null;
}
