"use client";

import { SparklesIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { getMe } from "@/lib/me";

const LAUNCHER = 'button[aria-controls="assistant-panel"]';

/**
 * Same condition as the launcher (components/assistant-launcher.tsx), from the shared /api/auth/me answer (no request
 * of its own), and shown only once the launcher's toggle is on the page (its chunk can arrive later). A click presses
 * that toggle, so the panel, its focus handling and the conversation stay the launcher's; when the panel is already
 * open, its question box gets the focus.
 */
export default function AskIslandBody({ label }: { label: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let watch: MutationObserver | undefined;
    void getMe().then((me) => {
      if (!me?.user || me.assistant !== true) return;
      const found = () => !!document.querySelector(LAUNCHER) && (setOn(true), true);
      if (found()) return;
      watch = new MutationObserver(() => found() && watch?.disconnect());
      watch.observe(document.body, { childList: true, subtree: true });
    });
    return () => watch?.disconnect();
  }, []);
  if (!on) return null;
  return (
    <button
      type="button"
      className={buttonVariants({ variant: "assistant", size: "lg" })}
      onClick={() => {
        const launcher = document.querySelector<HTMLButtonElement>(LAUNCHER);
        if (launcher?.getAttribute("aria-expanded") === "true") document.querySelector<HTMLElement>("#assistant-panel textarea")?.focus();
        else launcher?.click();
      }}
    >
      <SparklesIcon aria-hidden />
      {label}
    </button>
  );
}
