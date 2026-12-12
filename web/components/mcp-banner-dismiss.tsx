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
      }}
      className="relative flex shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors after:absolute after:-inset-1 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <X aria-hidden className="size-4" />
    </button>
  );
}
