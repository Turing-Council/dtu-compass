import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";
import { type Access, ConnectPicker, SignInFirst, UseAccount } from "./connect-picker";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.connect.title, description: t.connect.description, alternates: alternates(locale, "/connect") };
}

type Step = { text: string; code?: string };
// Numbered by a CSS counter so the client-only sign-in step can join the list without renumbering the rest.
const BADGE =
  "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background tabular-nums [counter-increment:step] before:content-[counter(step)]";
type ClientId = "claude" | "chatgpt" | "claudeCode" | "codex" | "cursor" | "vscode";

/**
 * AGT-12: how to add DTU Compass to an AI client over MCP. One picker: the client, and whether it gets course data
 * only (the public server) or the student's plans too (the signed-in server, OAuth). Steps, address and an
 * agent prompt follow the choice.
 */
export default async function ConnectPage() {
  const { t } = await getI18n();
  const c = t.connect;
  const publicUrl = new URL("/mcp/public", process.env.SITE_URL || "http://localhost:3000").toString();
  const accountUrl = new URL("/mcp", publicUrl).toString(); // the signed-in server (OAuth), for the student's own plans
  const copy = { label: c.copy, done: c.copied };

  const clients: { id: ClientId; name: string; icon: string; agent: boolean }[] = [
    { id: "claude", name: c.claudeName, icon: "/brands/claude.svg", agent: false },
    { id: "chatgpt", name: "ChatGPT", icon: "/brands/chatgpt.svg", agent: false },
    { id: "claudeCode", name: "Claude Code", icon: "/brands/claude-code.svg", agent: true },
    { id: "codex", name: "Codex", icon: "/brands/codex.svg", agent: true },
    { id: "cursor", name: "Cursor", icon: "/brands/cursor.svg", agent: true },
    { id: "vscode", name: "VS Code", icon: "/brands/vscode.svg", agent: true },
  ];

  const steps = (id: ClientId, access: Access, url: string): Step[] => {
    const code: Partial<Record<ClientId, string>> = {
      claudeCode: `claude mcp add --transport http dtu-compass ${url}`,
      codex: `codex mcp add dtu-compass --url ${url}`,
      cursor: JSON.stringify({ mcpServers: { "dtu-compass": { url } } }, null, 2),
      vscode: JSON.stringify({ servers: { "dtu-compass": { type: "http", url } } }, null, 2),
    };
    const list: Step[] = c.steps[id].map((text, i) => ({ text, code: i === 0 ? code[id] : undefined }));
    const extra = id === "chatgpt" && access === "public" ? c.chatgptPublic : access === "account" ? c.signIn[id] : null;
    if (extra) list.splice(list.length - 1, 0, { text: extra });
    if (id === "claudeCode" && access === "account") list[list.length - 1] = { text: c.askNow }; // already started to sign in
    return list;
  };

  const panel = (client: (typeof clients)[number], access: Access) => {
    const url = access === "account" ? accountUrl : publicUrl;
    return (
      <div className="flex max-w-2xl flex-col gap-5">
        <div>
          <h2 className="text-h2">{c.addTo(client.name)}</h2>
          {client.id === "claude" && <p className="mt-1 text-caption text-muted-foreground">{c.claudeSub}</p>}
          <p className="mt-3 text-muted-foreground">
            {c.body[access]}
            {access === "public" && (
              <>
                {" "}
                <UseAccount>{c.useAccount}</UseAccount>
              </>
            )}
          </p>
        </div>
        <div>
          <Code text={url} copy={copy} />
          <p className="mt-2 text-caption font-normal text-muted-foreground">{c.note[access]}</p>
        </div>
        <ol className="flex flex-col gap-3 [counter-reset:step]">
          {access === "account" && <SignInFirst text={c.signInFirst} badge={BADGE} />}
          {steps(client.id, access, url).map((s) => (
            <li key={s.text} className="flex gap-3">
              <span aria-hidden className={BADGE} />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <p>{s.text}</p>
                {s.code && <Code text={s.code} copy={copy} />}
              </div>
            </li>
          ))}
        </ol>
        {client.id === "chatgpt" && <p className="text-caption font-normal text-muted-foreground">{c.chatgptPlan}</p>}
        {access === "account" && <p className="text-caption font-normal text-muted-foreground">{c.check}</p>}
        {client.agent && (
          <div>
            <p className="font-medium">{c.promptLabel}</p>
            <div className="mt-2">
              <Code text={c.prompt(url, access === "account")} copy={copy} wrap />
            </div>
          </div>
        )}
      </div>
    );
  };

  const panels: Record<string, ReactNode> = {};
  for (const client of clients) for (const access of ["public", "account"] as const) panels[`${client.id}:${access}`] = panel(client, access);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 md:py-14">
      <div className="max-w-3xl">
        <p className="label-mono text-muted-foreground">{c.eyebrow}</p>
        <h1 className="mt-3 text-h1 text-balance">{c.h1}</h1>
        <p className="mt-4 max-w-2xl text-muted-foreground">{c.lead}</p>
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
          <CopyButton text={c.prompt(accountUrl, true)} label={c.onboard} done={c.copied} />
          <p className="text-caption font-normal text-muted-foreground">{c.onboardHint}</p>
        </div>
      </div>

      <section data-tour="connect" aria-label={c.pick} className="mt-10 rounded-lg border bg-card p-5 sm:p-8">
        <ConnectPicker
          clients={clients.map(({ id, name, icon }) => ({ id, name, icon }))}
          panels={panels}
          pick={c.pick}
          accessLabel={c.accessLabel}
          accessNames={c.access}
          connected={c.connected}
        />
      </section>

      <section aria-labelledby="try-h" className="mt-14">
        <h2 id="try-h" className="text-h2">
          {c.ask}
        </h2>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {c.examples.map((e) => (
            <div key={e.title} className="rounded-lg border bg-card p-5">
              <h3 className="font-medium">{e.title}</h3>
              <ul className="mt-2 flex flex-col gap-1.5 text-caption font-normal text-muted-foreground">
                {e.qs.map((q) => (
                  <li key={q}>“{q}”</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="reach-h" className="mt-14 border-t pt-10">
        <h2 id="reach-h" className="text-h2">
          {c.reachTitle}
        </h2>
        <ul className="mt-4 flex max-w-2xl list-disc flex-col gap-3 pl-5 text-muted-foreground marker:text-muted-foreground">
          {c.reach.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** An address, command or config to copy. One line scrolls sideways instead of wrapping into what looks like two commands. */
function Code({ text, copy, wrap }: { text: string; copy: { label: string; done: string }; wrap?: boolean }) {
  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted py-2 pr-2 pl-3">
      <pre className={`min-w-0 flex-1 py-1 font-mono text-caption text-foreground ${wrap ? "whitespace-pre-wrap [overflow-wrap:anywhere]" : "overflow-x-auto whitespace-pre"}`}>
        <code className="select-all">{text}</code>
      </pre>
      <CopyButton text={text} label={copy.label} done={copy.done} size="sm" />
    </div>
  );
}
