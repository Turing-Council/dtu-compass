"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { AssistantStrings } from "@/components/assistant-launcher";
import { PAGE_BODY } from "@/components/page-body";
import { NotLoaded, type PersonalStrings, usePersonal } from "@/components/personal";
import { Skeleton } from "@/components/skeleton";
import { callTool } from "@/lib/call-tool";
import type { Dict } from "@/lib/i18n";
import { rowsOf } from "@/lib/my-plans";
import type { S } from "@/lib/plan-text";
import type { Programme } from "@/lib/programme";
import type { WhenWords } from "@/lib/when";

// Rows, menus and windows come after the answer (PERF-03).
const load = () => import("./account-plans").then((m) => m.AccountPlans, () => null);
const StillHere = dynamic(() => import("./browser-plans").then((m) => m.StillHere, () => () => null), { ssr: false });

async function ask() {
  const [me, List] = await Promise.all([callTool("/api/v1/get_me"), load()]);
  if (me.status === 401) return "out";
  return me.body?.plans && List ? { rows: rowsOf(me.body.plans), max: me.body.max_plans, List } : null;
}

export type PlansProps = {
  title: string;
  lead: string;
  /** The page's title without its buttons, for as long as there is no list. */
  head: ReactNode;
  /** t.plans.client */
  s: Dict["plans"]["client"];
  /** t.plan.windows */
  w: S;
  when: WhenWords;
  assistant: AssistantStrings;
  locale: "en" | "da";
  programmes: Programme[];
  /** The card beside the list. */
  children: ReactNode;
};

/** The plans page after the browser has asked who it is. Without an answer the plans of this browser still open. */
export function MyPlans({ page, personal, ...props }: PlansProps & { page: Dict["plans"]["page"]; personal: PersonalStrings }) {
  const [state, retry] = usePersonal(ask);
  if (typeof state === "string")
    return (
      <Frame head={props.head} card={props.children}>
        <NotLoaded state={state} retry={retry} s={personal} signedOut={page.signedOut} title={page.unavailable} text={page.unavailableText}>
          <Shape />
        </NotLoaded>
        {state !== "loading" && <StillHere s={props.s} w={props.w} locale={props.locale} programmes={props.programmes} />}
      </Frame>
    );
  const { List, rows, max } = state.data;
  return <List first={rows} max={max} {...props} />;
}

/** The page around the list: its title, and the card beside it. */
export function Frame({ head, card, children }: { head: ReactNode; card?: ReactNode; children: ReactNode }) {
  return (
    <div className={`${PAGE_BODY} flex flex-col gap-6 lg:gap-10`}>
      {head}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,17fr)_minmax(0,13fr)] lg:items-start lg:gap-10 xl:gap-20">
        <div className="flex min-w-0 flex-col gap-6 lg:gap-10">{children}</div>
        {card}
      </div>
    </div>
  );
}

const Shape = () => (
  <div aria-hidden className="flex flex-col gap-3 lg:gap-4">
    {[0, 1].map((i) => (
      <div key={i} className="rounded-xl border bg-card p-(--card-pad)">
        <Skeleton of="text" />
      </div>
    ))}
  </div>
);
