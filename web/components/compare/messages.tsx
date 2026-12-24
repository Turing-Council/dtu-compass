"use client";

// The messages of /saved and /compare ("Added to your plan", with Undo): fetched after the page is there, so first-load
// JS stays in budget (PERF-03). Their place goes once the site's layout has one <Toaster> for every page.
import dynamic from "next/dynamic";
import type { toast } from "@/components/toast";

/** The place messages appear; one on the page. A file that does not come leaves only this out. */
export const Messages = dynamic(
  () =>
    import("@/components/toast").then(
      (m) => ({ default: m.Toaster }),
      () => ({ default: () => null }),
    ),
  { ssr: false },
);

export const say = (message: Parameters<typeof toast>[0]) =>
  void import("@/components/toast").then(
    (m) => m.toast(message),
    () => {},
  );
