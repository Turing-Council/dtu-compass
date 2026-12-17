"use client";

import { Tabs } from "@base-ui/react/tabs";

/**
 * Tab pill glide (T14, guidelines §1.5) for Base UI Tabs (horizontal): one indicator that slides to the active tab,
 * transform only (a 1px span moved with translateX and stretched with scaleX), its leading edge first (a short stretch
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
      style={({ activeTabPosition: p, activeTabSize: s }) => (p && s ? { transform: `translateX(${p.left}px) scaleX(${s.width})` } : undefined)}
      // Keyed by position, the bar remounts on every change, so its stretch keyframe plays each time.
      render={(props, { activeTabPosition }) => (
        <span {...props}>
          <span key={activeTabPosition?.left} className="tab-glide-bar" />
        </span>
      )}
    />
  );
}
