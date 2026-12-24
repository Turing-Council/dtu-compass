"use client";

import dynamic from "next/dynamic";
import { NotLoaded, type PersonalStrings, usePersonal } from "@/components/personal";
import { Skeleton } from "@/components/skeleton";
import type { components } from "@/lib/api/schema";
import { callTool } from "@/lib/call-tool";
import type { SignedIn } from "@/lib/me";
import type { AccountProps } from "./parts";

// Everything with a form or a window comes after the answer (PERF-03).
const load = () => import("./parts");
const Parts = dynamic(() => load().then((m) => m.Parts), { ssr: false, loading: () => <Shape /> });

export type Loaded = { me: components["schemas"]["GetMeOut"]; tokens: components["schemas"]["ListPersonalTokensOut"]; accountUrl?: string };

async function ask({ account_url }: SignedIn): Promise<Loaded | "out" | null> {
  void load().catch(() => {});
  const [me, tokens] = await Promise.all([callTool("/api/v1/get_me"), callTool("/api/v1/list_personal_tokens")]);
  if (me.status === 401 || tokens.status === 401) return "out";
  return me.body && tokens.body ? { me: me.body, tokens: tokens.body, accountUrl: account_url } : null;
}

/** The account page after the browser has asked who it is. The token tools are web-only (`auth="web"`): no assistant or token reaches them. */
export function Account({ page, personal, ...props }: Omit<AccountProps, "loaded" | "onThisPage"> & { page: { signedOut: string; unavailable: string; unavailableText: string; onThisPage: string }; personal: PersonalStrings }) {
  const [state, retry] = usePersonal(ask);
  if (typeof state === "string")
    return (
      <NotLoaded state={state} retry={retry} s={personal} signedOut={page.signedOut} title={page.unavailable} text={page.unavailableText}>
        <Shape />
      </NotLoaded>
    );
  return <Parts loaded={state.data} onThisPage={page.onThisPage} {...props} />;
}

const Shape = () => (
  <div aria-hidden className="flex max-w-reading flex-col gap-6 lg:ml-71">
    {[0, 1].map((i) => (
      <div key={i} className="rounded-xl border bg-card p-(--card-pad)">
        <Skeleton of="text" />
      </div>
    ))}
  </div>
);
