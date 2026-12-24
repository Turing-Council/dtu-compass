"use client";

import { X } from "lucide-react";
import { MCP_BANNER_KEY } from "@/components/theme-script";

/** Hides the MCP banner now and, through theme-script.ts, before first paint on every later page. */
export function McpBannerDismiss({ label }: { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => {
        document.documentElement.setAttribute("data-mcp-banner", "off");
        try {
          localStorage.setItem(MCP_BANNER_KEY, "off");
        } catch {}
        // The cross is gone with the bar: the focus goes on where the page begins.
        document.getElementById("main")?.focus({ preventScroll: true });
      }}
      className="tactile-sm hit-pad flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground"
    >
      <X aria-hidden strokeWidth={1.75} className="size-4" />
    </button>
  );
}
