"use client";

import { useEffect, useEffectEvent } from "react";
import { useLater } from "@/components/use-later";
import type { CategoryKind } from "@/lib/programme";
import { usePlannerState } from "./planner-context";

/** The tabs of "Add courses". */
export type AddTab = "search" | "saved" | "suggested" | "thesis";

/** The one window the planner can have open (use-planner.ts `openWindow`). `only`: one part of the degree, `rule`: one of its rules. */
export type PlanWindow =
  | { kind: "create" }
  | { kind: "edit" }
  | { kind: "add"; term: string; tab?: AddTab; only?: CategoryKind; rule?: string }
  | { kind: "share" }
  | { kind: "calendar"; term?: string }
  | { kind: "history" }
  | { kind: "delete" }
  | { kind: "full"; then: "create" | "import" | "copy" }; // five plans already

const load = () => import("./windows-body");

/**
 * The planner's windows: planner.tsx puts it beside the page, inside the provider. They come in a file of their own when
 * the page is idle or the first one is opened; when that file can't be loaded the page stays and says so.
 */
export function PlanWindows() {
  const { window, closeWindow } = usePlannerState();
  const body = useLater(load, { early: true });
  const show = useEffectEvent(() => body.setOpen(true));
  useEffect(() => {
    if (window) show();
  }, [window]);
  const failed = !!body.problem;
  const close = useEffectEvent(closeWindow);
  useEffect(() => {
    if (failed) close();
  }, [failed]);
  return (
    <>
      {body.Part && <body.Part />}
      {body.problem}
    </>
  );
}
