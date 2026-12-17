"use client";

import { CopyIcon, HeartIcon, PlusIcon, Trash2Icon } from "lucide-react";
import dynamic from "next/dynamic";
import { type ReactNode, useState, useTransition } from "react";
import { ConfirmCheck } from "@/components/motion/confirm-check";
import { HoldButton } from "@/components/motion/hold-button";
import { IconSwap } from "@/components/motion/icon-swap";
import { LiquidIcon } from "@/components/motion/liquid-icon";
import { LiquidToggle } from "@/components/motion/liquid-toggle";
import { Magnetic } from "@/components/motion/magnetic";
import { startMove } from "@/components/motion/move";
import { ProgressButton } from "@/components/motion/progress-button";
import { SegmentedControl } from "@/components/motion/segmented-control";
import { Switch } from "@/components/motion/switch";
import { TabsGlide } from "@/components/motion/tabs-glide";
import { useConfirm } from "@/components/motion/use-confirm";
import { useInViewOnce } from "@/components/motion/use-in-view-once";
import { MoveTransition } from "@/components/motion/view-transition";
import { buttonVariants } from "@/components/ui/button-variants";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

function ProgressDemo({ t }: { t: Dict["common"] }) {
  const [value, setValue] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [done, confirm] = useConfirm();
  const [indet, startIndet] = useTransition();
  const [doneIndet, confirmIndet] = useConfirm();
  return (
    <>
      <ProgressButton
        pending={pending}
        value={value}
        done={done}
        pendingLabel="Importing"
        doneLabel="Imported"
        onClick={() => {
          setPending(true);
          let v = 0;
          const id = setInterval(() => {
            v += 0.2;
            setValue(Math.min(v, 1));
            if (v >= 1) {
              clearInterval(id);
              setTimeout(() => {
                setPending(false);
                setValue(null);
                confirm();
              }, 200);
            }
          }, 300);
        }}
      >
        Import (determinate)
      </ProgressButton>
      <ProgressButton
        tone="secondary"
        pending={indet}
        done={doneIndet}
        pendingLabel={t.working}
        doneLabel={t.saved}
        onClick={() =>
          startIndet(async () => {
            await new Promise((r) => setTimeout(r, 1600));
            confirmIndet();
          })
        }
      >
        Save (indeterminate)
      </ProgressButton>
    </>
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

const TERMS = ["Autumn", "Spring"] as const;
function MoveDemo() {
  const [where, setWhere] = useState<Record<string, (typeof TERMS)[number]>>({ "00001": "Autumn", "00002": "Autumn", "00003": "Spring" });
  return (
    <div className="grid w-full grid-cols-2 gap-3">
      {TERMS.map((term) => (
        <div key={term} className="flex min-h-32 flex-col gap-2 rounded-md border p-2">
          <p className="label-mono text-muted-foreground">{term}</p>
          {Object.entries(where)
            .filter(([, w]) => w === term)
            .map(([code]) => (
              <MoveTransition key={code} id={`styleguide-${code}`}>
                <button
                  type="button"
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                  onClick={() => startMove(() => setWhere((w) => ({ ...w, [code]: term === "Autumn" ? "Spring" : "Autumn" })))}
                >
                  {code} → {term === "Autumn" ? "Spring" : "Autumn"}
                </button>
              </MoveTransition>
            ))}
        </div>
      ))}
    </div>
  );
}

export function MotionDemo({ t }: { t: Dict["common"] }) {
  const [liked, setLiked] = useState(false);
  const [summer, setSummer] = useState(false);
  const [deleted, setDeleted] = useState(0);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Demo title="T3 IconSwap + T1 ConfirmCheck (useConfirm)" note="Copy → check crossfades with scale and blur; the check draws, the button pulses once, back after 1.5 s.">
        <CopyDemo t={t} />
      </Demo>
      <Demo title="T1 CSS-only (data-done)" note="Server markup: an island only flips data-done on the host. data-done=&quot;still&quot; shows it without a pulse.">
        <AttributeDemo t={t} />
        <span className={`confirm-host ${buttonVariants({ variant: "ghost", size: "sm" })}`} data-done="still">
          <IconSwap from={<PlusIcon />} to={<ConfirmCheck />} on={false} /> In plan
        </span>
      </Demo>
      <Demo title="T20 LiquidToggle" note="On: squash, overshoot, settle while the fill rises. Off: it drains. aria-pressed toggle.">
        <LiquidToggle pressed={liked} onPressedChange={setLiked} label="More like this" icon={<HeartIcon />} filled={<HeartIcon fill="currentColor" />} className={buttonVariants({ variant: "ghost", size: "icon" })} />
        <span className="liquid inline-flex" data-on="">
          <LiquidIcon icon={<HeartIcon />} filled={<HeartIcon fill="currentColor" />} />
        </span>
        <span className="text-caption text-muted-foreground">server markup, already on: no squash</span>
      </Demo>
      <Demo title="T12 HoldButton" note="Hold 1.2 s (pointer, Enter or Space). Early release drains. A screen reader click arms “Press again to confirm”.">
        <HoldButton
          onConfirm={() => setDeleted((n) => n + 1)}
          strings={{ label: <><Trash2Icon aria-hidden /> {t.holdToDelete}</>, hint: t.holdHint, holding: t.holding, cancelled: t.holdCancelled, armed: t.pressAgain, done: "Deleted" }}
        />
        <span className="text-caption text-muted-foreground tabular-nums">Deleted {deleted}×</span>
      </Demo>
      <Demo title="T16 ProgressButton" note="The pill flattens into the bar in place, then grows back and confirms. Indeterminate only while pending.">
        <ProgressDemo t={t} />
      </Demo>
      <Demo title="T11 Switch" note="The knob stretches while it travels and lands round; pressing widens it.">
        <label className="flex items-center gap-3 text-caption">
          <Switch checked={summer} onCheckedChange={setSummer} /> Show summer
        </label>
      </Demo>
      <Demo title="T13 Magnetic" note="Fine pointer only: the button leans ≤ 6 px, its label ≤ 9 px, then springs back. Off under reduced motion.">
        <Magnetic>
          <a href="#motion-primitives" className={buttonVariants({ size: "lg" })}>
            <span data-magnetic-label>Open the planner</span>
          </a>
        </Magnetic>
      </Demo>
      <Demo title="T14 Tab glide + SegmentedControl" note="One indicator glides, leading edge first. Segmented: radio semantics, arrow keys.">
        <Tabs defaultValue="grades" className="w-full">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="grades">Grades</TabsTrigger>
            <TabsTrigger value="evaluations">Evaluations</TabsTrigger>
            <TabsGlide />
          </TabsList>
          <TabsContent value="overview" className="text-caption text-muted-foreground">Overview panel</TabsContent>
          <TabsContent value="grades" className="text-caption text-muted-foreground">Grades panel</TabsContent>
          <TabsContent value="evaluations" className="text-caption text-muted-foreground">Evaluations panel</TabsContent>
        </Tabs>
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
      <Demo title="T2 View transition: move" note="startMove() = startTransition + addTransitionType('move'): the chip glides to the other term. Other transitions don't animate it.">
        <MoveDemo />
      </Demo>
      <Demo title="motion (LazyMotion)" note="m from motion/react-m inside <MotionIsland>; the feature bundle loads on demand. Only in lazy islands (eslint).">
        <IslandDemo />
      </Demo>
    </div>
  );
}
