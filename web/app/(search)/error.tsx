"use client";

// API unavailable (503, unreachable) or any other render error: a calm state, served as a 500 with
// Cache-Control: no-store, so the CDN never caches an outage.
export { Unavailable as default } from "@/components/unavailable";
