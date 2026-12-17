"use client";

import { useSyncExternalStore } from "react";
import { CopyIcon } from "lucide-react";
import { ConfirmCheck } from "@/components/motion/confirm-check";
import { IconSwap } from "@/components/motion/icon-swap";
import { useConfirm } from "@/components/motion/use-confirm";
import { buttonVariants } from "@/components/ui/button-variants";

const noop = () => () => {};

/**
 * "Copy" for a snippet. Renders nothing until hydrated (the text is selectable without JS anyway). On success the copy
 * icon turns into a check that draws itself and the button pulses once (T1); "Copied" is announced as text.
 */
export function CopyButton({ text, label = "Copy", done = "Copied", size = "lg", onCopied }: { text: string; label?: string; done?: string; size?: "sm" | "lg"; onCopied?: () => void }) {
  const ready = useSyncExternalStore(noop, () => true, () => false); // false on the server, true once hydrated
  const [copied, confirm] = useConfirm(2000);
  if (!ready) return null;
  const icon = size === "sm" ? "size-3.5" : "size-4";
  return (
    <button
      type="button"
      // No clipboard (insecure context, old browser) or refused: nothing happens.
      onClick={() =>
        navigator.clipboard?.writeText(text).then(
          () => {
            confirm();
            onCopied?.();
          },
          () => {},
        )
      }
      data-done={copied ? "" : undefined}
      className={`confirm-host ${buttonVariants({ variant: "secondary", size })}`}
    >
      <IconSwap on={copied} from={<CopyIcon className={icon} />} to={<ConfirmCheck className={icon} />} />
      <span aria-live="polite">{copied ? done : label}</span>
    </button>
  );
}
