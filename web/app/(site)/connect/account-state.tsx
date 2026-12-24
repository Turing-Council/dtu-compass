"use client";

import { type ReactNode, useEffect, useState } from "react";
import { getMe } from "@/lib/me";

type Account = "out" | "in" | "agent";

/**
 * AGT-07: /mcp never makes an account, so who is signed out signs in here first; otherwise their assistant only says that the
 * connection failed. `children` (the message for that) shows once we know they are signed out. With an assistant connected
 * already, it says so.
 */
export function AccountState({ connected, children }: { connected: string; children: ReactNode }) {
  const [account, setAccount] = useState<Account>();
  useEffect(() => {
    // `undefined`: this api has no web sign-in, so there is nothing to say.
    getMe().then(async (me) => {
      if (!me) return;
      if (!me.user) return setAccount("out");
      const r = await fetch("/api/v1/get_me", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => null);
      const body = r?.ok ? await r.json().catch(() => null) : null;
      setAccount(body?.agent_connected ? "agent" : "in"); // may be missing from an older api
    });
  }, []);
  if (account === "agent")
    return (
      <p className="text-detail text-muted-foreground">
        <span aria-hidden>✓</span> {connected}
      </p>
    );
  return account === "out" ? children : null;
}
