"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Banner } from "@/components/banner";
import { SelectField } from "@/components/ui/select-field";
import { TextLink } from "@/components/ui/text-link";
import { getMe } from "@/lib/me";

/** The assistants on a phone, where six tabs don't fit: a choice goes to the same address as the tab. */
export function AssistantField({ options, ...field }: { label: string; closeLabel: string; value: string; options: { value: string; label: string; href: string }[] }) {
  const router = useRouter();
  return <SelectField {...field} placeholder={field.label} options={options} onValueChange={(v) => router.push(options.find((o) => o.value === v)!.href, { scroll: false })} />;
}

type Account = "out" | "in" | "agent";

/**
 * AGT-07: /mcp never makes an account, so who is signed out signs in here first; otherwise their assistant only says that the
 * connection failed. Shown with "With my plans" once we know. With an assistant connected already, it says so.
 */
export function AccountState({ plans, title, text, action, connected, signIn }: { plans: boolean; title: string; text: string; action: string; connected: string; signIn: string }) {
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
  if (account === "agent") return <p className="text-detail text-muted-foreground">✓ {connected}</p>;
  if (account !== "out" || !plans) return null;
  return (
    <Banner
      title={title}
      action={
        <TextLink href={signIn} prefetch={false} size="sm">
          {action}
        </TextLink>
      }
    >
      {text}
    </Banner>
  );
}
