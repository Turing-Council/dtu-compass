"use client";

import { Tabs } from "@base-ui/react/tabs";
import { createContext, Fragment, type ReactNode, useContext, useEffect, useState } from "react";
import { getMe } from "@/lib/me";

export type Access = "public" | "account";
type Client = { id: string; name: string; icon: string };

const PickAccess = createContext<(a: Access) => void>(() => {});

/**
 * The assistant tabs and the "With my plans / Course data only" switch. The panels are rendered on the server, one per
 * client and access; this only picks which one shows. Without JS the first client's account panel is shown.
 */
export function ConnectPicker({
  clients,
  panels,
  pick,
  accessLabel,
  accessNames,
  connected,
}: {
  clients: Client[];
  panels: Record<string, ReactNode>;
  pick: string;
  accessLabel: string;
  accessNames: Record<Access, string>;
  connected: string;
}) {
  const [access, setAccess] = useState<Access>("account");
  const [agent, setAgent] = useState(false);
  useEffect(() => {
    // Signed in only (get_me is 401 otherwise). `agent_connected` may be missing from an older api.
    getMe().then(async (me) => {
      if (!me) return setAccess("public"); // no web sign-in on this api, so no account to connect
      if (!me.user) return;
      const r = await fetch("/api/v1/get_me", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => null);
      const body = r?.ok ? await r.json().catch(() => null) : null;
      setAgent(body?.agent_connected ?? false);
    });
  }, []);
  return (
    <PickAccess value={setAccess}>
      <Tabs.Root defaultValue={clients[0].id}>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            <p className="text-caption text-muted-foreground">{pick}</p>
            <Tabs.List className="-mx-1 mt-2 flex flex-wrap gap-1 p-1">
              {clients.map((c) => (
                <Tabs.Tab
                  key={c.id}
                  value={c.id}
                  className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-transparent px-3 text-caption whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground data-active:border-border data-active:bg-background data-active:text-foreground"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- tiny static SVG mark */}
                  <img src={c.icon} alt="" width={20} height={20} className="size-5" />
                  {c.name}
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </div>
          <fieldset className="flex shrink-0 rounded-full border bg-background p-0.5">
            <legend className="sr-only">{accessLabel}</legend>
            {(["account", "public"] as const).map((a) => (
              <label
                key={a}
                className="relative inline-flex h-8 cursor-pointer items-center rounded-full px-1.5 text-caption whitespace-nowrap text-muted-foreground transition-colors min-[360px]:px-3 has-checked:bg-foreground has-checked:text-background has-focus-visible:ring-2 has-focus-visible:ring-ring"
              >
                <input type="radio" name="access" value={a} checked={access === a} onChange={() => setAccess(a)} className="sr-only" />
                {accessNames[a]}
              </label>
            ))}
          </fieldset>
        </div>
        {agent && <p className="mt-3 text-caption font-normal text-muted-foreground"><span aria-hidden>✓</span> {connected}</p>}
        {clients.map((c) => (
          <Tabs.Panel key={c.id} value={c.id} className="mt-6 border-t pt-6">
            {/* Keyed: Chrome keeps stale CSS step counters when React reuses the list and drops the sign-in step. */}
            <Fragment key={access}>{panels[`${c.id}:${access}`]}</Fragment>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </PickAccess>
  );
}

/** In the public panel: a text link that flips the switch to "With my plans". */
export function UseAccount({ children }: { children: ReactNode }) {
  const setAccess = useContext(PickAccess);
  return (
    <button
      type="button"
      onClick={() => {
        setAccess("account");
        // This button unmounts with the panel; keep keyboard focus on the switch.
        setTimeout(() => document.querySelector<HTMLInputElement>("input[name=access][value=account]")?.focus());
      }}
      className="cursor-pointer text-left text-link underline">
      {children}
    </button>
  );
}

/**
 * AGT-07: /mcp never creates an account, so a signed-out student signs in here first; otherwise their client only says
 * the connection failed. The account panel's first step, rendered only once we know they're signed out. The step
 * numbers are CSS counters, so the server-rendered steps after it renumber themselves.
 */
let knownOut = false; // remembered, so switching back to this panel doesn't flash without the step

export function SignInFirst({ text, badge }: { text: string; badge: string }) {
  const [out, setOut] = useState(knownOut);
  useEffect(() => {
    getMe().then((me) => setOut((knownOut = me?.user === null)));
  }, []);
  if (!out) return null;
  return (
    <li className="flex gap-3">
      <span aria-hidden className={badge} />
      <a href={`/api/auth/login?return_to=${encodeURIComponent(location.pathname)}`} className="text-link underline">
        {text}
      </a>
    </li>
  );
}
