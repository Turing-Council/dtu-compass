"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const noop = () => () => {};

/** "Copy" for a snippet. Renders nothing until hydrated (the text is selectable without JS anyway). */
export function CopyButton({ text, label = "Copy", done = "Copied" }: { text: string; label?: string; done?: string }) {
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
      className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-border-strong bg-glass px-4 text-caption font-medium transition-[transform,background-color] duration-150 ease-out hover:bg-glass-hover active:scale-[0.97]"
    >
      <span aria-live="polite">{copied ? done : label}</span>
    </button>
  );
}
