"use client";

// Saved and Compare fetch what a press needs after the page is there: menus, windows, the plan and the messages are
// each their own chunk, so first-load JS stays in budget (PERF-03).
import dynamic from "next/dynamic";
import { type ComponentProps, type ReactElement, type ReactNode, type Ref, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { toast } from "@/components/toast";

/** The place messages appear; one on the page. */
export const Messages = dynamic(() => import("@/components/toast").then((m) => m.Toaster), { ssr: false });
export const say = (message: Parameters<typeof toast>[0]) => void import("@/components/toast").then((m) => m.toast(message));

/** A module, null until it has arrived. It is fetched as soon as the part that asks for it is on the screen. */
export function useLater<T>(load: () => Promise<T>): T | null {
  const [module, setModule] = useState<T | null>(null);
  useEffect(() => {
    void load()
      .then((m) => setModule(() => m))
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- `load` is the same import every time
  return module;
}

type Trigger = ReactElement<ComponentProps<"button"> & { ref?: Ref<HTMLButtonElement> }>;

/**
 * The button of a menu that is still on its way. A press before the menu is there opens it when it arrives, and the
 * focus stays on the button.
 */
export function LaterMenu<T>({ load, label, className, children, menu }: { load: () => Promise<T>; label: string; className: string; children: ReactNode; menu: (module: T, trigger: Trigger, defaultOpen: boolean) => ReactNode }) {
  const [module, setModule] = useState<T | null>(null);
  const [wanted, setWanted] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const held = useRef(false);
  useEffect(() => {
    void load()
      .then((m) => {
        held.current = document.activeElement === button.current;
        setModule(() => m);
      })
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- `load` is the same import every time
  useLayoutEffect(() => {
    if (module && held.current) button.current?.focus();
  }, [module]);
  const trigger = (
    <button ref={button} type="button" aria-label={label} aria-haspopup="menu" className={className}>
      {children}
    </button>
  );
  if (module) return menu(module, trigger, wanted);
  return (
    <button ref={button} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={false} className={className} onClick={() => setWanted(true)}>
      {children}
    </button>
  );
}
