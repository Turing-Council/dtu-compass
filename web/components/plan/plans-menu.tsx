"use client";

import { CalendarPlus, Copy, Download, History, Pencil, Plus, Redo2, Share, Trash2, Undo2, Upload } from "lucide-react";
import { type ReactElement, useRef, useSyncExternalStore } from "react";
import { useMedia, WIDE } from "@/components/motion/use-media";
import { Menu, MenuDivider, MenuGroup, MenuItem } from "@/components/ui/menu";
import { stepText } from "@/lib/plan-history";
import { localSumText, planSumText } from "@/lib/plan-words";
import { usePlannerState } from "./planner-context";
import { usePlanActions } from "./use-plan-actions";
import { downloadPlan } from "./use-share";
import type { PlanWindow } from "./windows";

const never = () => () => {};
const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);
const icon = { "aria-hidden": true, strokeWidth: 1.75 } as const;

/**
 * The student's plans behind the plan's name (PLAN-01, PLAN-10): switch, new, import, undo and redo with the change they
 * are about, and what can be done with this plan. The plan's head passes the name as `trigger`. On a phone Share and Add
 * to calendar are here too, because the head has no room for them.
 */
export function PlansMenu({ trigger }: { trigger: ReactElement }) {
  const state = usePlannerState();
  const { w: s, locale, active, plan, info, programmes, choices, pick, store, account, openWindow } = state;
  const actions = usePlanActions();
  const wide = useMedia(WIDE);
  const mac = useSyncExternalStore(never, isMac, () => false);
  const box = useRef<HTMLSpanElement>(null);
  // The row that was pressed is gone when a window closes, so the focus goes to the plan's name.
  const name = () => box.current?.querySelector<HTMLElement>("button") ?? null;
  const show = (window: PlanWindow) => openWindow(window, name());

  const openId = account?.open?.a.id;
  const row = (c: (typeof choices)[number]) => {
    const local = store.plans.find((p) => p.id === c.key);
    const chosen = openId ? c.key === `acct:${openId}` : c.key === active?.id;
    const detail = local ? localSumText(s, local, info, programmes, locale) : chosen && plan ? planSumText(s, plan, info, programmes.some((p) => p.code === plan.programme), locale) : null;
    return <MenuItem key={c.key} label={c.title} detail={detail} selected={chosen} onSelect={() => !chosen && pick(c.key)} />;
  };
  const mine = choices.filter((c) => !c.account);
  const undone = active?.versions[active.cursor + 1];
  return (
    <span ref={box} className="contents">
      <Menu trigger={trigger} title={s.yourPlans} closeLabel={s.close}>
        {account ? (
          <>
            {choices.length > mine.length && <MenuGroup label={s.inAccount}>{choices.filter((c) => c.account).map(row)}</MenuGroup>}
            {mine.length > 0 && <MenuGroup label={s.inBrowser}>{mine.map(row)}</MenuGroup>}
          </>
        ) : wide ? (
          <MenuGroup label={s.yourPlans}>{mine.map(row)}</MenuGroup>
        ) : (
          mine.map(row)
        )}
        <MenuItem icon={<Plus {...icon} />} label={s.newTitle} onSelect={() => actions.newPlan(name())} />
        <MenuItem icon={<Upload {...icon} />} label={s.importPlan} detail={state.connected ? undefined : state.s.needsConnection} disabled={!state.connected} onSelect={() => actions.importPlan(name())} />
        {active && plan && (
          <>
            <MenuDivider />
            <MenuItem
              icon={<Undo2 {...icon} />}
              label={s.undo}
              detail={state.canUndo ? stepText(s, active.versions[active.cursor].label, locale) : s.nothingToUndo}
              endText={wide ? (mac ? "⌘Z" : "Ctrl+Z") : undefined}
              disabled={!state.canUndo}
              onSelect={state.undo}
            />
            <MenuItem
              icon={<Redo2 {...icon} />}
              label={s.redo}
              detail={undone && stepText(s, undone.label, locale)}
              endText={wide ? (mac ? "⇧⌘Z" : "Ctrl+Shift+Z") : undefined}
              disabled={!state.canRedo}
              onSelect={state.redo}
            />
            <MenuDivider />
            {!wide && (
              <>
                <MenuItem icon={<Share {...icon} />} label={s.sharePlan} onSelect={() => show({ kind: "share" })} />
                <MenuItem icon={<CalendarPlus {...icon} />} label={s.addCalendar} onSelect={() => show({ kind: "calendar" })} />
              </>
            )}
            <MenuItem icon={<Pencil {...icon} />} label={s.editTitle} onSelect={() => show({ kind: "edit" })} />
            <MenuItem icon={<Copy {...icon} />} label={s.makeCopy} onSelect={() => actions.copyPlan(name())} />
            <MenuItem icon={<History {...icon} />} label={s.historyTitle} onSelect={() => show({ kind: "history" })} />
            <MenuItem icon={<Download {...icon} />} label={s.download} onSelect={() => downloadPlan(plan)} />
            <MenuItem icon={<Trash2 {...icon} />} label={s.deleteThis} danger onSelect={() => show({ kind: "delete" })} />
          </>
        )}
      </Menu>
    </span>
  );
}
