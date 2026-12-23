"use client";

import { type Target } from "@/components/plan/use-board";
import { type Item, type Plan, type Status } from "@/lib/plan";
import { type CategoryKind } from "@/lib/programme";
import type { Issue } from "./actions";
import { type Change, moveChange } from "@/lib/plan-changes";
import { type S } from "@/lib/plan-text";
import { type Info } from "@/lib/plan-view";

// What the parts of the board share: the context they all get, and the two ways they change the plan.

export type Edit = (fn: (p: Plan) => Plan, label: string) => void;

export type Ctx = {
  s: S;
  locale: "en" | "da";
  plan: Plan;
  info: Info;
  tn: (t: string) => string;
  edit: Edit;
  say: (msg: string) => void;
  aim: (t: Target) => void;
  claim: (t: Target) => Target | null;
  issuesFor: (id: string) => Issue[];
  terms: string[];
  ects: Map<string, number>;
  /** The empty state's example: no editing controls (I-5). */
  readOnly: boolean;
  /** Phones: a card's actions open in a bottom sheet instead of inline. */
  openSheet: (item: string, term: string) => void;
  /** Unfolds the semester that holds `term`, so what is focused next is on screen (UX-01). */
  reveal: (term: string) => void;
  /** The card was not on this plan's board last render: it was just added (or brought back by undo). */
  isNew: (id: string) => boolean;
  /** Each item's programme category from the check (PLAN-13); empty without an MSc programme. */
  category: Record<string, CategoryKind>;
};

export const DOT: Record<Status, string> = { planned: "border border-foreground", enrolled: "bg-ring", passed: "bg-success", failed: "bg-destructive" };

export const DAYS = { en: ["Mon", "Tue", "Wed", "Thu", "Fri"], da: ["Man", "Tir", "Ons", "Tor", "Fre"] };

/** Makes a change: one undo step, and its announcement. */
export function apply(ctx: Ctx, change: Change) {
  ctx.edit(change.edit, change.label);
  if (change.said) ctx.say(change.said);
}

export function moveItem(ctx: Ctx, item: Item, to: string) {
  apply(ctx, moveChange(ctx.s, ctx.tn, item, to));
}
