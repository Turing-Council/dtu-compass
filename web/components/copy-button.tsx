"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { buttonVariants } from "@/components/ui/button-variants";

const noop = () => () => {};

/** "Copy" for a snippet. Renders nothing until hydrated (the text is selectable without JS anyway). */
export function CopyButton({ text, label = "Copy", done = "Copied", size = "lg" }: { text: string; label?: string; done?: string; size?: "sm" | "lg" }) {
  const ready = useSyncExternalStore(noop, () => true, () => false); // false on the server, true once hydrated
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  if (!ready) return null;
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}
      className={buttonVariants({ variant: "secondary", size })}
    >
      <span aria-live="polite">{copied ? done : label}</span>
    </button>
  );
}
