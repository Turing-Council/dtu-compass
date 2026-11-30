"use client";

import { useEffect } from "react";
import "./globals.css";

// Replaces the root layout when it throws, so it brings its own document. It is part of every route's first-load JS
// (PERF-03): a few static English words, no language detection. No inline script or style (CSP, ADR-002).
export default function GlobalError({ error }: { error: unknown }) {
  // Lazy: lib/report-error stays out of the root bundle (PERF-03).
  useEffect(() => void import("@/lib/report-error").then((m) => m.reportError(error)), [error]);
  return (
    <html lang="en">
      <body className="p-8">
        <h1>Temporarily unavailable</h1>
        <a href="">Try again</a>
      </body>
    </html>
  );
}
