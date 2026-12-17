"use client";

import { Tabs } from "@base-ui/react/tabs";
import { useLayoutEffect, useRef } from "react";

/**
 * Tab pill glide (T14, guidelines §1.5) for Base UI Tabs (horizontal): one indicator that slides to the active tab,
 * transform only (a 1px span moved with translate and stretched with scaleX; placed by the tab's top too, so a wrapping
 * tab list works), its leading edge first (a short stretch
 * towards the direction of travel, from Base UI's `data-activation-direction`, then it contracts on arrival).
 * Put it inside the Tabs list, after the tabs: `<Tabs.List>…tabs…<TabsGlide /></Tabs.List>`.
 *
 * Before hydration Base UI keeps it hidden and the active tab's own `data-active` style shows (keep it); once the
 * indicator shows, app/motion.css hides the active tab's underline. No `renderBeforeHydration` (its inline script
 * would break the nonce CSP).
 *
 * CSS hooks: `.tab-glide` (underline by default: 2px, current colour; restyle with `className`), `.tab-glide-bar`.
 */
export function TabsGlide({ className = "" }: { className?: string }) {
  return (
    <Tabs.Indicator
      className={`tab-glide ${className}`}
      // Along the active tab's bottom edge, over its 2px underline.
      style={({ activeTabPosition: p, activeTabSize: s }) => (p && s ? { transform: `translate(${p.left}px, ${p.top + s.height - 2}px) scaleX(${s.width})` } : undefined)}
      render={(props) => (
        <span {...props}>
          <GlideBar />
        </span>
      )}
    />
  );
}

/** The bar replays its stretch when the active tab changes, not when the list resizes (the indicator only moves then). */
function GlideBar() {
  const ref = useRef<HTMLSpanElement>(null);
  const tab = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const active = el?.closest('[role="tablist"]')?.querySelector('[role="tab"][data-active]') ?? null;
    if (el && tab.current && active !== tab.current) {
      el.style.animation = "none";
      void el.offsetWidth; // restart the CSS animation
      el.style.animation = "";
    }
    tab.current = active;
  });
  return <span ref={ref} className="tab-glide-bar" />;
}
