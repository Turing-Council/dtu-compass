"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { buttonVariants } from "@/components/ui/button-variants";

const noop = () => () => {};

/** "Copy" for a snippet. Renders nothing until hydrated (the text is selectable without JS anyway). */
export function CopyButton({ text, label = "Copy", done = "Copied", size = "lg", onCopied }: { text: string; label?: string; done?: string; size?: "sm" | "lg"; onCopied?: () => void }) {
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
      // No clipboard (insecure context, old browser) or refused: nothing happens.
      onClick={() =>
        navigator.clipboard?.writeText(text).then(
          () => {
            setCopied(true);
            onCopied?.();
          },
          () => {},
        )
      }
      className={buttonVariants({ variant: "secondary", size })}
    >
      <span aria-live="polite">{copied ? done : label}</span>
    </button>
  );
}
