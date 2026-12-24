"use client";

import { ArrowLeft, ArrowUpRight, Bookmark, Flag, Languages, Plus, Search, SlidersHorizontal, Trash2, X } from "lucide-react";
import dynamic from "next/dynamic";
import { type ReactNode, useId, useState } from "react";
import type { SearchStrings } from "@/components/search-panel";
import { Banner } from "@/components/banner";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { CheckboxRow } from "@/components/filters";
import { Bang, Bars1, Bars2, Bars3, StarFilled, TriangleDown, TriangleUp } from "@/components/icons";
import { InfoPopover } from "@/components/info-popover";
import { SegmentedControl } from "@/components/motion/segmented-control";
import { Switch } from "@/components/motion/switch";
import { Signal } from "@/components/signal";
import { Skeleton } from "@/components/skeleton";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Confirm, Window, WindowFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Menu, MenuDivider, MenuGroup, MenuItem } from "@/components/ui/menu";
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { RadioRow } from "@/components/ui/radio-row";
import { RangeSlider } from "@/components/ui/range-slider";
import { SelectField } from "@/components/ui/select-field";
import { SelectList } from "@/components/ui/select-list";
import { SwitchRow } from "@/components/ui/switch-row";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TextLink } from "@/components/ui/text-link";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { RangeValue } from "@/lib/range";

const OPEN: RangeValue = { min: null, max: null };
const LEVEL = ["Light", "Normal", "Heavy"];
const TERMS = [
  { value: "f26", label: "Autumn 2026" },
  { value: "s27", label: "Spring 2027" },
  { value: "f27", label: "Autumn 2027", detail: "Your last semester" },
];
// The MSc programmes are only sample words here; the real list comes from get_dataset_info.
const PROGRAMMES = [
  { value: "ba", label: "MSc in Business Analytics" },
  { value: "cse", label: "MSc in Computer Science and Engineering" },
  { value: "ee", label: "MSc in Electrical Engineering" },
  { value: "hcai", label: "MSc in Human-Centered Artificial Intelligence" },
  { value: "mmc", label: "MSc in Mathematical Modelling and Computation" },
  { value: "other", label: "Another programme or exchange", detail: "We check clashes and ECTS, but not the rules of your programme.", always: true },
];

function Part({ name, children, wide }: { name: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t pt-4">
      <h3 className="text-small font-semibold text-muted-foreground">{name}</h3>
      <div className={wide ? "flex flex-col gap-3" : "flex flex-wrap items-center gap-3"}>{children}</div>
    </div>
  );
}

/** The search window's second job (components/command-palette.tsx, `pick`): loaded when it is first opened. */
const SearchWindow = dynamic(() => import("@/components/command-palette"), { ssr: false });
function AddCourseDemo({ s }: { s: SearchStrings }) {
  const [codes, setCodes] = useState<string[]>([]);
  const [open, setOpen] = useState<boolean | null>(null); // null: not loaded yet
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>{s.add.title}</Button>
      <p role="status" className="text-detail text-muted-foreground">On the list: {codes.join(", ") || "none"}</p>
      {open !== null && <SearchWindow open={open} onOpenChange={setOpen} origin={null} prefix="" s={s} pick={{ has: codes, onPick: (code) => setCodes([...codes, code]) }} />}
    </>
  );
}

function Loading() {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      loading={busy}
      onClick={() => {
        setBusy(true);
        setTimeout(() => setBusy(false), 2000);
      }}
    >
      {busy ? "Saving…" : "Press to save"}
    </Button>
  );
}

function Ranges() {
  const [two, setTwo] = useState<RangeValue>({ min: null, max: 2 });
  const [most, setMost] = useState<RangeValue>(OPEN);
  const [least, setLeast] = useState<RangeValue>({ min: 4, max: null });
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      <RangeSlider label="Workload" lowEnd="Light" highEnd="Heavy" min={1} max={3} value={two} onValueChange={setTwo} handleLabels={{ min: "Lowest workload", max: "Highest workload" }} stepText={(n) => LEVEL[n - 1]} valueText={two.min === null && two.max === null ? "Any" : `${LEVEL[(two.min ?? 1) - 1]} to ${LEVEL[(two.max ?? 3) - 1].toLowerCase()}`} />
      <RangeSlider label="Workload, at most" lowEnd="1" highEnd="5" handles="at-most" min={1} max={5} step={0.5} value={most} onValueChange={setMost} valueText={most.max === null ? "Any" : `${most.max.toFixed(1)} or less`} />
      <RangeSlider label="Student rating" lowEnd="1" highEnd="5" handles="at-least" min={1} max={5} step={0.5} value={least} onValueChange={setLeast} valueText={least.min === null ? "Any" : `${least.min.toFixed(1)} or more`} />
      <RangeSlider label="Pass rate" lowEnd="0%" highEnd="100%" handles="at-least" min={0} max={100} value={OPEN} onValueChange={() => {}} valueText="Any" disabled />
    </div>
  );
}

/**
 * The plain parts with their states. Hover and focus are live: use the pointer and the Tab key. What opens over the page
 * (menus, lists, windows, messages) hangs on <body>, so it has the theme of the page, not of the box it stands in.
 */
export function PartsDemo({ search }: { search: SearchStrings }) {
  const id = useId();
  const [sort, setSort] = useState("match");
  const [view, setView] = useState("Msc");
  const [fits, setFits] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  return (
    <div className="flex flex-col gap-6">
      <Part name="Button">
        <Button>Primary</Button>
        <Button variant="dark" icon={<SlidersHorizontal aria-hidden strokeWidth={1.75} />}>
          Dark
        </Button>
        <Button variant="secondary" arrow>
          Secondary
        </Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="destructive">Destructive</Button>
      </Part>
      <Part name="Button, sizes, disabled, loading">
        <Button size="sm">Small</Button>
        <Button size="lg">Large</Button>
        <Button disabled>Primary</Button>
        <Button variant="dark" disabled>
          Dark
        </Button>
        <Button variant="secondary" disabled>
          Secondary
        </Button>
        <Button variant="ghost" disabled>
          Ghost
        </Button>
        <Loading />
        <Button variant="secondary" loading>
          Saving…
        </Button>
      </Part>
      <Part name="Icon button and Tooltip">
        <Tooltip>
          <TooltipTrigger render={<Button variant="ghost" size="icon" aria-label="Save 00000" aria-pressed={saved} onClick={() => setSaved(!saved)} />}>
            <Bookmark aria-hidden strokeWidth={1.75} fill={saved ? "currentColor" : "none"} />
          </TooltipTrigger>
          <TooltipContent>Save 00000</TooltipContent>
        </Tooltip>
        <Button variant="secondary" size="icon" aria-label="Add">
          <Plus aria-hidden strokeWidth={1.75} />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Close">
          <X aria-hidden strokeWidth={1.75} />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Pressed" aria-pressed>
          <Bookmark aria-hidden strokeWidth={1.75} fill="currentColor" />
        </Button>
        <Button variant="secondary" size="icon" aria-label="Disabled" disabled>
          <Plus aria-hidden strokeWidth={1.75} />
        </Button>
      </Part>
      <Part name="Link and Key hint">
        <TextLink href="#parts" startIcon={<ArrowLeft aria-hidden strokeWidth={1.75} />}>
          Back to courses
        </TextLink>
        <TextLink href="#parts" kind="underlined" size="sm" endIcon={<ArrowUpRight aria-hidden strokeWidth={1.75} />}>
          Open the course page
        </TextLink>
        <Kbd>⌘K</Kbd>
      </Part>
      <Part name="Field" wide>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Name of your plan" placeholder="My plan" help="Only you can see it." />
          <Field label="Search" icon={<Search strokeWidth={1.75} />} placeholder="Find a course" type="search" />
          <Field label="Name of your plan" defaultValue="My plan" error="You already have a plan with this name." />
          <Field label="Name of your plan" defaultValue="My plan" disabled />
          <Field kind="area" label="What did you see?" placeholder="The exam is in May, not in June." />
          <Field kind="area" label="What did you see?" defaultValue="The exam is in May." error="This did not send. Try again." />
        </div>
      </Part>
      <Part name="Select field and Select list" wide>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectField label="Term" placeholder="Choose" options={TERMS} closeLabel="Close" />
          <SelectField label="Start" placeholder="Choose" options={TERMS} closeLabel="Close" error="Pick a term first." />
          <SelectField label="End" placeholder="Choose" options={TERMS} defaultValue="s27" closeLabel="Close" disabled />
          <SelectList label="What do you study?" placeholder="Choose a programme" options={PROGRAMMES} searchLabel="Search programmes" nothingFound="No programme with this name. We know the rules of five MSc programmes so far." closeLabel="Close" />
        </div>
      </Part>
      <Part name="Chip">
        <Chip kind="choose">Term</Chip>
        <Chip kind="choose" count={3}>
          Level
        </Chip>
        <Chip kind="on" aria-label="Remove Spring">
          Spring
        </Chip>
        <Chip kind="toggle" pressed={fits} onClick={() => setFits(!fits)}>
          Fits my plan
        </Chip>
        <Chip kind="toggle" pressed>
          In English
        </Chip>
        <Chip kind="choose" disabled>
          Term
        </Chip>
        <Chip kind="on" disabled>
          Spring
        </Chip>
      </Part>
      <Part name="Segment">
        <SegmentedControl aria-label="Level" value={view} onValueChange={setView} options={["Msc", "Bsc", "Beng"].map((v) => ({ value: v, label: v }))} />
      </Part>
      <Part name="Checkbox and Checkbox row" wide>
        <div className="flex gap-4">
          <Checkbox aria-label="Off" />
          <Checkbox aria-label="On" defaultChecked />
          <Checkbox aria-label="Some" mixed />
          <Checkbox aria-label="Off, disabled" disabled />
          <Checkbox aria-label="On, disabled" defaultChecked disabled />
          <Checkbox aria-label="Some, disabled" mixed disabled />
        </div>
        <div className="max-w-66">
          <CheckboxRow label="Bachelor (BSc)" count={412} defaultChecked />
          <CheckboxRow label="Master (MSc)" count={630} />
          <CheckboxRow label="PhD" count={0} disabled />
        </div>
      </Part>
      <Part name="Radio row" wide>
        <fieldset className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <legend className="sr-only">Who can see your plan</legend>
          <RadioRow name={`${id}-r`} label="Only you" detail="Nobody else can open it." defaultChecked />
          <RadioRow name={`${id}-r`} label="Anyone with the link" detail="Without your grades." />
          <RadioRow name={`${id}-off`} label="Your council" detail="Not available yet." disabled />
        </fieldset>
      </Part>
      <Part name="Switch and Switch row" wide>
        <div className="flex gap-4">
          <Switch aria-label="Off" />
          <Switch aria-label="On" defaultChecked />
          <Switch aria-label="Off, disabled" disabled />
          <Switch aria-label="On, disabled" defaultChecked disabled />
        </div>
        <SwitchRow label="Only show what differs" detail="Hidden, about the same: ECTS, language, workload." />
        <div className="max-w-70">
          <SwitchRow label="Vis, hvilke kurser jeg har bestået eller ikke bestået" />
        </div>
      </Part>
      <Part name="Range slider" wide>
        <Ranges />
      </Part>
      <Part name="Tab" wide>
        <Tabs defaultValue="overview">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="grades">Grades</TabsTrigger>
            <TabsTrigger value="reviews" count={3}>
              Reviews
            </TabsTrigger>
          </TabsList>
          <TabsContent value="overview">What the course is about.</TabsContent>
          <TabsContent value="grades">How it went.</TabsContent>
          <TabsContent value="reviews">What students say.</TabsContent>
        </Tabs>
      </Part>
      <Part name="Menu and Menu item">
        <Menu title="Sort by" closeLabel="Close" trigger={<Button variant="secondary" arrow>Sort by</Button>}>
          <MenuItem label="Best match" selected={sort === "match"} onSelect={() => setSort("match")} />
          <MenuItem label="Average grade" selected={sort === "grade"} onSelect={() => setSort("grade")} />
          <MenuItem label="Workload" selected={sort === "work"} onSelect={() => setSort("work")} />
        </Menu>
        <Menu title="Example course" closeLabel="Close" trigger={<Button variant="secondary" arrow>Actions</Button>}>
          <MenuItem icon={<Plus aria-hidden strokeWidth={1.75} />} label="Add to plan…" onSelect={() => toast({ kind: "done", text: "00000 added to Autumn 2026", action: { label: "Undo", onClick: () => {} } })} />
          <MenuItem icon={<Bookmark aria-hidden strokeWidth={1.75} />} label="Add my grade" detail="You can do this when the exam is over." disabled />
          <MenuDivider />
          <MenuGroup label="More">
            <MenuItem icon={<Languages aria-hidden strokeWidth={1.75} />} label="Language" endText="English" />
            <MenuItem icon={<Flag aria-hidden strokeWidth={1.75} />} label="To the top of the parts" href="#parts" />
            <MenuItem icon={<Trash2 aria-hidden strokeWidth={1.75} />} label="Delete this plan" danger onSelect={() => setDeleting(true)} />
          </MenuGroup>
        </Menu>
      </Part>
      <Part name="Window, Window header, Window footer, Confirm">
        <Window trigger={<Button variant="secondary">Modal</Button>} title="Name your plan" text="You can change it later." closeLabel="Close" footer={<WindowFooter cancel="Cancel" note="1 plan"><Button>Save</Button></WindowFooter>}>
          <Field label="Name" defaultValue="My plan" />
        </Window>
        <Window kind="drawer" trigger={<Button variant="secondary">Drawer</Button>} title="Add courses" closeLabel="Close" footer={<WindowFooter cancel="Cancel" note="2 selected"><Button>Add 2 courses, 15 ECTS</Button></WindowFooter>}>
          {Array.from({ length: 24 }, (_, i) => (
            <p key={i}>Line {i + 1}. The content scrolls, the head and the foot stay.</p>
          ))}
        </Window>
        <Window kind="sheet" trigger={<Button variant="secondary">Sheet</Button>} title="Your token" closeLabel="Close">
          <p>From the bottom, at most 90% high and 640 px wide.</p>
        </Window>
        <Confirm open={deleting} onOpenChange={setDeleting} trigger={<Button variant="secondary">Confirm</Button>} title="Delete “Plan B”?" cancel="Keep it" action="Delete plan" onConfirm={() => toast({ kind: "done", text: "Plan B deleted" })}>
          The plan is only on this device, so it cannot be brought back.
        </Confirm>
      </Part>
      <Part name="Search window, adding a course">
        <AddCourseDemo s={search} />
      </Part>
      <Part name="Signal">
        {(["problem", "warning", "tip", "good"] as const).flatMap((kind) => [<Signal key={kind} kind={kind} label={kind} />, <Signal key={`${kind}-sm`} kind={kind} size="sm" label={`${kind}, small`} />])}
      </Part>
      <Part name="Banner" wide>
        <Banner title="What happened">What it means and what you can do.</Banner>
        <Banner tone="warning" title="Two courses clash on Monday morning" action={<TextLink href="#parts" kind="underlined" size="sm">Move one</TextLink>} otherAction={<TextLink href="#parts" kind="underlined" size="sm">Keep both</TextLink>}>
          00000 and 00001 are both in slot 1A.
        </Banner>
        <Banner tone="problem" title="What happened">
          What it means and what you can do.
        </Banner>
        <Banner tone="neutral" title="What happened" onClose={() => {}} closeLabel="Close">
          What it means and what you can do.
        </Banner>
      </Part>
      <Part name="Toast">
        <Button variant="secondary" onClick={() => toast({ kind: "done", text: "00000 removed from Autumn 2027", action: { label: "Undo", onClick: () => toast({ kind: "done", text: "00000 is back" }) } })}>
          Done
        </Button>
        <Button variant="secondary" onClick={() => toast({ kind: "problem", text: "You can compare 4 courses at a time. Take one out first." })}>
          Problem
        </Button>
      </Part>
      <Part name="Info popover, and a plain Popover">
        <span className="flex items-center gap-2">
          Average grade
          <InfoPopover id={`${id}-info`} label="Average grade" aria="What average grade means">
            <p>The average of all grades on the 7-step scale. “Low” means lower than most courses at DTU.</p>
            <TextLink href="/methodology" size="sm" className="mt-2">
              How it’s calculated
            </TextLink>
          </InfoPopover>
        </span>
        <Popover>
          <PopoverTrigger render={<Chip kind="choose" />}>Level</PopoverTrigger>
          <PopoverContent align="start">
            <PopoverTitle>Level</PopoverTitle>
            <PopoverDescription>For content that is not a list of choices.</PopoverDescription>
          </PopoverContent>
        </Popover>
      </Part>
      <Part name="Empty state" wide>
        <EmptyState title="Nothing saved yet" heading="h3" actions={<Button>Browse courses</Button>}>
          Tap the bookmark on a course to keep it here.
        </EmptyState>
        <EmptyState align="center" signal={<Signal kind="tip" />} title="Nothing saved yet" heading="h3" actions={<><Button>Browse courses</Button><Button variant="secondary">Other</Button></>}>
          Tap the bookmark on a course to keep it here.
        </EmptyState>
      </Part>
      <Part name="Skeleton" wide>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Skeleton of="course-card" />
          <Skeleton of="tile" />
          <Skeleton of="semester" />
          <div className="flex flex-col gap-4">
            <Skeleton of="text" />
            <Skeleton of="row" />
          </div>
        </div>
        <Skeleton of="plan-head" />
      </Part>
      <Part name="Our own icons">
        <StarFilled className="text-star" aria-label="Star" />
        <TriangleUp aria-label="High" />
        <TriangleDown aria-label="Low" />
        <Bang aria-label="Problem" />
        <Bars1 aria-label="Light" />
        <Bars2 aria-label="Normal" />
        <Bars3 aria-label="Heavy" />
      </Part>
    </div>
  );
}
