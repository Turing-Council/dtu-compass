"use client";

import { SparklesIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { getMe } from "@/lib/me";

/**
 * Same condition as the launcher (components/assistant-launcher.tsx), from the shared /api/auth/me answer (no request
 * of its own). A click presses the launcher's own toggle, so the panel, its focus handling and the conversation stay
 * the launcher's; when the panel is already open, its question box gets the focus.
 */
export default function AskIslandBody({ label }: { label: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void getMe().then((me) => setOn(!!me?.user && me.assistant === true));
  }, []);
  if (!on) return null;
  return (
    <button
      type="button"
      className={buttonVariants({ variant: "assistant", size: "lg" })}
      onClick={() => {
        const launcher = document.querySelector<HTMLButtonElement>('button[aria-controls="assistant-panel"]');
        if (launcher?.getAttribute("aria-expanded") === "true") document.querySelector<HTMLElement>("#assistant-panel textarea")?.focus();
        else launcher?.click();
      }}
    >
      <SparklesIcon aria-hidden />
      {label}
    </button>
  );
}
