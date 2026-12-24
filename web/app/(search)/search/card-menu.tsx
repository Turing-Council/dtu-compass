"use client";

import { ArrowLeftRight, ArrowUpRight, Bookmark, Flag, Plus, ThumbsDown, ThumbsUp } from "lucide-react";
import type { ReactElement } from "react";
import { useSaved } from "@/components/save-button";
import { toast } from "@/components/toast";
import { Menu, MenuDivider, MenuItem } from "@/components/ui/menu";
import { addCompare, readCompareHere, readTray, setCompareHere } from "@/lib/compare";
import { fill } from "@/lib/format";
import { addCourse, current, loadStore, nextOfferedTerm, saveStore, undo } from "@/lib/plan";
import { termName } from "@/lib/plan-text";
import { setSavedHere } from "@/lib/saved";
import { changed } from "@/lib/search-filters";
import { useCompared } from "./compare-bar";
import { useLive } from "./live";

const ICON = { "aria-hidden": true, strokeWidth: 1.75 } as const;

/** Everything you can do with a course, on its card. "Not this" is only there in a list made from other courses. */
export function CardMenu({ trigger, code, title, periods }: { trigger: ReactElement; code: string; title: string; periods: string[] }) {
  const { s, parts, state, change } = useLive();
  const { menu } = s;
  const saved = useSaved().includes(code);
  const compared = useCompared().includes(code);
  const inList = !!state.like;

  function plan() {
    const { store, newer } = loadStore(localStorage);
    if (newer) return toast({ kind: "problem", text: s.plan.newer });
    const active = store.plans.find((p) => p.id === store.active) ?? null;
    const name = (active && current(active).title) || s.plan.untitled;
    if (active && current(active).items.some((i) => i.code === code)) return toast({ kind: "done", text: fill(s.alreadyPlanned, { code, plan: name }) });
    const term = nextOfferedTerm(periods, new Date());
    const when = termName(term, parts.locale);
    const res = addCourse(store, active?.id ?? null, code, term, `+ ${code} · ${when}`, { id: crypto.randomUUID(), title: s.plan.untitled, label: s.plan.create }, Date.now());
    if (!res) return toast({ kind: "problem", text: s.plan.tooMany });
    if (!saveStore(localStorage, res.store)) return toast({ kind: "problem", text: s.plan.saveError });
    toast({
      kind: "done",
      text: fill(s.planned, { code, plan: name, term: when }),
      action: {
        label: s.undo,
        onClick: () => {
          // As the plan is now: a step back in it, and only while adding this course is still the last step.
          const { store: later, newer: no } = loadStore(localStorage);
          if (no) return;
          const plans = later.plans.map((p) => (p.id === res.planId && current(p).items.some((i) => i.code === code) && !(active && current(active).items.some((i) => i.code === code)) ? undo(p) : p));
          saveStore(localStorage, { ...later, plans });
        },
      },
    });
  }

  function compare() {
    const { codes, full } = addCompare(readTray(readCompareHere()), code);
    if (full) return toast({ kind: "problem", text: s.compare.tooMany });
    if (!setCompareHere(codes)) toast({ kind: "problem", text: s.plan.saveError });
  }

  function hide() {
    // The course that takes this place in the list gets the focus.
    const at = [...document.querySelectorAll<HTMLElement>("#results [data-card-menu]")].findIndex((b) => b.dataset.cardMenu === code);
    const links = () => document.querySelectorAll<HTMLElement>("#results [data-card-link]");
    const focus = (i: number) => (links()[Math.min(i, links().length - 1)] ?? document.getElementById("list-title"))?.focus({ preventScroll: true });
    change((now) => changed(now, { not: [...(now.not ?? []), code] }), {
      then: () => {
        focus(at);
        toast({
          kind: "done",
          text: fill(s.nowHidden, { code }),
          action: { label: s.undo, onClick: () => change((now) => changed(now, { not: (now.not ?? []).filter((c) => c !== code) }), { then: () => focus(at) }) },
        });
      },
    });
  }

  return (
    <Menu defaultOpen align="end" title={title} closeLabel={s.close} trigger={trigger}>
      <MenuItem icon={<Plus {...ICON} />} label={menu.plan} onSelect={plan} />
      <MenuItem icon={<ArrowLeftRight {...ICON} />} label={compared ? menu.inCompare : menu.compare} disabled={compared} onSelect={compare} />
      <MenuItem icon={<Bookmark {...ICON} fill={saved ? "currentColor" : "none"} />} label={saved ? menu.saved : menu.save} onSelect={() => !setSavedHere(code, !saved) && toast({ kind: "problem", text: parts.saveProblem })} />
      {/* In a list it joins the courses there; else it starts one. */}
      <MenuItem
        icon={<ThumbsUp {...ICON} />}
        label={menu.like}
        onSelect={() => change((now) => (now.like ? changed(now, { like: [...now.like, code] }) : { like: [code] }), { scroll: true, then: () => document.getElementById("list-title")?.focus({ preventScroll: true }) })}
      />
      {inList && <MenuItem icon={<ThumbsDown {...ICON} />} label={menu.not} onSelect={hide} />}
      <MenuDivider />
      <MenuItem
        icon={<ArrowUpRight {...ICON} />}
        newTab
        href={`https://kurser.dtu.dk/course/${code}`}
        label={
          <>
            {menu.official}
            <span className="sr-only"> ({s.newTab})</span>
          </>
        }
      />
      <MenuItem icon={<Flag {...ICON} />} href={`${parts.base}/course/${code}#sources`} label={menu.report} />
    </Menu>
  );
}
