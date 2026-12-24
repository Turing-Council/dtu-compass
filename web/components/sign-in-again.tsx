"use client";

import type { ComponentProps } from "react";
import { Window, WindowFooter } from "@/components/ui/dialog";
import { buttonVariants } from "@/components/ui/button-variants";

/** Asks for a fresh sign-in before something that can't be undone. Nobody is sent away without a press, and `href` leads back here. */
export function SignInAgain({ open, onOpenChange, title, text, href, action, cancel, closeLabel, finalFocus }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; text: string; href: string; action: string; cancel: string; closeLabel: string; finalFocus?: ComponentProps<typeof Window>["finalFocus"] }) {
  return (
    <Window
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      closeLabel={closeLabel}
      finalFocus={finalFocus}
      footer={
        <WindowFooter cancel={cancel}>
          <a href={href} data-slot="button" className={buttonVariants()}>
            {action}
          </a>
        </WindowFooter>
      }
    >
      <p>{text}</p>
    </Window>
  );
}
