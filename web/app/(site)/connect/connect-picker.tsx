"use client";

import { Tabs } from "@base-ui/react/tabs";
import { type ReactNode, useState } from "react";

export type Access = "public" | "account";
type Client = { id: string; name: string; icon: string };

/**
 * The assistant tabs and the "Course data / With my plans" switch. The panels are rendered on the server, one per
 * client and access; this only picks which one shows. Without JS the first client's public panel is shown.
 */
export function ConnectPicker({
  clients,
  panels,
  pick,
  accessLabel,
  accessNames,
}: {
  clients: Client[];
  panels: Record<string, ReactNode>;
  pick: string;
  accessLabel: string;
  accessNames: Record<Access, string>;
}) {
  const [access, setAccess] = useState<Access>("public");
  return (
    <Tabs.Root defaultValue={clients[0].id}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <p className="text-caption text-muted-foreground">{pick}</p>
          <Tabs.List className="-mx-1 mt-2 flex flex-wrap gap-1 p-1">
            {clients.map((c) => (
              <Tabs.Tab
                key={c.id}
                value={c.id}
                className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-transparent px-3 text-caption whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-active:border-border data-active:bg-background data-active:text-foreground"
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
          {(["public", "account"] as const).map((a) => (
            <label
              key={a}
              className="relative inline-flex h-8 cursor-pointer items-center rounded-full px-3 text-caption text-muted-foreground transition-colors has-checked:bg-foreground has-checked:text-background has-focus-visible:ring-2 has-focus-visible:ring-ring"
            >
              <input type="radio" name="access" value={a} checked={access === a} onChange={() => setAccess(a)} className="sr-only" />
              {accessNames[a]}
            </label>
          ))}
        </fieldset>
      </div>
      {clients.map((c) => (
        <Tabs.Panel key={c.id} value={c.id} className="mt-6 border-t pt-6 focus-visible:outline-none">
          {panels[`${c.id}:${access}`]}
        </Tabs.Panel>
      ))}
    </Tabs.Root>
  );
}
