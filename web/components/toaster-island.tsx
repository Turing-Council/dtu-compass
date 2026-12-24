"use client";

import dynamic from "next/dynamic";

/** `<Toaster>` in a file of its own, after the page (PERF-03): in every layout. When it does not come, only the messages are missing. */
export const ToasterIsland = dynamic(() => import("@/components/toaster").then((m) => m.Toaster).catch(() => () => null), { ssr: false });
