"use client";

import { CopyIcon, PlusIcon, Trash2Icon } from "lucide-react";
import dynamic from "next/dynamic";
import { type ReactNode, useState } from "react";
import { ConfirmCheck } from "@/components/motion/confirm-check";
import { HoldButton } from "@/components/motion/hold-button";
import { IconSwap } from "@/components/motion/icon-swap";
import { SegmentedControl } from "@/components/motion/segmented-control";
import { Switch } from "@/components/motion/switch";
import { useConfirm } from "@/components/motion/use-confirm";
import { useInViewOnce } from "@/components/motion/use-in-view-once";
import { buttonVariants } from "@/components/ui/button-variants";
import type { Dict } from "@/lib/i18n";

// The one place outside the lazy islands that shows `motion` itself: loaded on demand like the islands are.
const IslandDemo = dynamic(() => import("./motion-island-demo"), { ssr: false });

function Demo({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-lg border p-4">
      <p className="label-mono text-muted-foreground">{title}</p>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
      <p className="text-caption text-muted-foreground">{note}</p>
    </div>
  );
}

function CopyDemo({ t }: { t: Dict["common"] }) {
  const [done, confirm] = useConfirm();
  return (
    <>
      <button type="button" className={`confirm-host ${buttonVariants({ variant: "secondary" })}`} data-done={done ? "" : undefined} onClick={confirm}>
        <IconSwap from={<CopyIcon />} to={<ConfirmCheck />} on={done} />
        {done ? t.copied : "Copy link"}
      </button>
      {/* The success is announced from outside the button (a live region inside it would become part of its name). */}
      <span role="status" className="sr-only">
        {done ? t.copied : ""}
      </span>
    </>
  );
}

/** Server markup an island toggles by attribute only (Explore's `+ Plan`): no React state inside the button. */
function AttributeDemo({ t }: { t: Dict["common"] }) {
  return (
    <button
      type="button"
      className={`confirm-host ${buttonVariants({ variant: "ghost", size: "sm" })}`}
      onClick={(e) => {
        const b = e.currentTarget;
        if (b.hasAttribute("data-done")) b.removeAttribute("data-done");
        else b.setAttribute("data-done", "");
        b.querySelector("[data-label]")!.textContent = b.hasAttribute("data-done") ? t.added : "Plan";
      }}
    >
      <IconSwap from={<PlusIcon />} to={<ConfirmCheck />} on={false} />
      <span data-label>Plan</span>
    </button>
  );
}

function RevealDemo() {
  const [ref, state] = useInViewOnce<HTMLDivElement>("styleguide:bars");
  return (
    <div ref={ref} data-reveal={state} data-reveal-dir="up" className="flex h-24 w-full items-end gap-2">
      {[20, 35, 55, 80, 95, 70, 45].map((h) => (
        <div key={h} className="flex-1 rounded-t-sm bg-chart-bar" style={{ height: `${h}%` }} />
      ))}
    </div>
  );
}

export function MotionDemo({ t }: { t: Dict["common"] }) {
  const [summer, setSummer] = useState(false);
  const [deleted, setDeleted] = useState(0);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Demo title="T3 IconSwap + T1 ConfirmCheck (useConfirm)" note="Copy → check crossfades; the check draws, back after 1.5 s.">
        <CopyDemo t={t} />
      </Demo>
      <Demo title="T1 CSS-only (data-done)" note="Server markup: an island only flips data-done on the host. data-done=&quot;still&quot; shows it without motion.">
        <AttributeDemo t={t} />
        <span className={`confirm-host ${buttonVariants({ variant: "ghost", size: "sm" })}`} data-done="still">
          <IconSwap from={<PlusIcon />} to={<ConfirmCheck />} on={false} /> In plan
        </span>
      </Demo>
      <Demo title="T12 HoldButton" note="Hold 1.2 s (pointer, Enter or Space). Early release drains. A screen reader click arms “Press again to confirm”.">
        <HoldButton
          onConfirm={() => setDeleted((n) => n + 1)}
          strings={{ label: <><Trash2Icon aria-hidden /> {t.holdToDelete}</>, hint: t.holdHint, holding: t.holding, cancelled: t.holdCancelled, armed: t.pressAgain, done: "Deleted" }}
        />
        <span className="text-caption text-muted-foreground tabular-nums">Deleted {deleted}×</span>
      </Demo>
      <Demo title="T11 Switch" note="The knob slides to the other side.">
        <label className="flex items-center gap-3 text-caption">
          <Switch checked={summer} onCheckedChange={setSummer} /> Show summer
        </label>
      </Demo>
      <Demo title="T14 SegmentedControl" note="One mark glides to the chosen part. Radio semantics, arrow keys.">
        <SegmentedControl
          aria-label="View"
          defaultValue="week"
          options={[
            { value: "day", label: "Day" },
            { value: "week", label: "Week" },
            { value: "month", label: "Month" },
            { value: "year", label: "Year" },
          ]}
        />
      </Demo>
      <Demo title="T5 useInViewOnce" note="Mounted below the fold: wipes up once when scrolled in; never again (soft navigation included). On screen at load: untouched.">
        <RevealDemo />
      </Demo>
      <Demo title="motion (LazyMotion)" note="m from motion/react-m inside <MotionIsland>; the feature bundle loads on demand. Only in lazy islands (eslint).">
        <IslandDemo />
      </Demo>
    </div>
  );
}
