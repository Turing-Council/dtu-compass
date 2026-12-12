import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import { listTools } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.connect.title, description: t.connect.description, alternates: alternates(locale, "/connect") };
}

/** AGT-12: how to add the public MCP server to an AI client, and the tools it offers (live from the registry). */
export default async function ConnectPage() {
  const { t } = await getI18n();
  const c = t.connect;
  const a = t.connectAccount;
  const copy = { label: c.copy, done: c.copied };
  const url = new URL("/mcp/public", process.env.SITE_URL || "http://localhost:3000").toString();
  const accountUrl = new URL("/mcp", url).toString(); // the signed-in server (OAuth), for the student's own plans
  const tools = await listTools().catch(() => null);

  return (
    // Same outer grid as every other page; the reading column stays narrow inside it.
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 md:py-14">
      <div className="max-w-3xl">
      <p className="label-mono text-muted-foreground">{c.eyebrow}</p>
      <h1 className="mt-3 text-h1 text-balance">{c.title}</h1>
      <p className="mt-4 text-muted-foreground">{c.lead}</p>

      <div data-tour="connect" className="glass mt-8 flex items-center gap-3 rounded-lg border p-5">
        <div className="min-w-0 flex-1">
          <p className="label-mono text-muted-foreground">{c.serverUrl}</p>
          <code className="mt-2 block font-mono text-body break-all select-all">{url}</code>
        </div>
        <CopyButton text={url} label={c.copyUrl} done={c.copied} />
      </div>

      <Client name="Claude Code">
        <p>{c.claudeCode}</p>
        <Code copy={copy}>{`claude mcp add --transport http dtu-compass ${url}`}</Code>
      </Client>
      <Client name={c.claudeDesktop}>
        <p>
          {c.claudeDesktopBody[0]}
          <b>{c.claudeDesktopBody[1]}</b>
          {c.claudeDesktopBody[2]}
        </p>
      </Client>
      <Client name="ChatGPT">
        <p>
          {c.chatgptBody[0]}
          <b>{c.chatgptBody[1]}</b>
          {c.chatgptBody[2]}
          <b>{c.chatgptBody[3]}</b>
          {c.chatgptBody[4]}
          <b>{c.chatgptBody[5]}</b>
          {c.chatgptBody[6]}
        </p>
      </Client>
      <Client name="Cursor">
        <p>
          {c.cursorBody[0]}
          <code className="font-mono">~/.cursor/mcp.json</code>
          {c.cursorBody[1]}
          <code className="font-mono">.cursor/mcp.json</code>
          {c.cursorBody[2]}
        </p>
        <Code copy={copy}>{JSON.stringify({ mcpServers: { "dtu-compass": { url } } }, null, 2)}</Code>
      </Client>
      <Client name="VS Code">
        <p>
          {c.vscodeBody[0]}
          <code className="font-mono">.vscode/mcp.json</code>
          {c.vscodeBody[1]}
        </p>
        <Code copy={copy}>{JSON.stringify({ servers: { "dtu-compass": { type: "http", url } } }, null, 2)}</Code>
      </Client>

      {/* I-3: the signed-in connector only shows the plan tools when the client was granted both scopes. */}
      <section aria-labelledby="account-h" className="mt-12 border-t pt-6">
        <h2 id="account-h" className="text-h2">
          {a.title}
        </h2>
        <p className="mt-4 text-muted-foreground">{a.body}</p>
        <div className="mt-4">
          <Code copy={copy}>{accountUrl}</Code>
        </div>
        <h3 className="mt-6 text-lg font-semibold tracking-[-0.01em]">{a.grantTitle}</h3>
        <dl className="mt-3 flex flex-col gap-2">
          {a.grant.map(([scope, what]) => (
            <div key={scope} className="flex flex-wrap gap-x-2">
              <dt className="font-mono text-caption">{scope}</dt>
              <dd className="text-muted-foreground">{what}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-caption font-normal text-muted-foreground">{a.grantHint}</p>
        <h3 className="mt-6 text-lg font-semibold tracking-[-0.01em]">{a.checkTitle}</h3>
        <p className="mt-2 text-muted-foreground">
          {a.check[0]}
          <code className="font-mono text-foreground">{a.check[1]}</code>
          {a.check[2]}
        </p>
      </section>

      <section aria-labelledby="tools-h" className="mt-12 border-t pt-6">
        <h2 id="tools-h" className="text-h2">
          {c.tools}
        </h2>
        {tools ? (
          <dl className="mt-4 border-t">
            {tools.map((t) => (
              <div key={t.name} className="grid gap-1 border-b py-4 sm:grid-cols-[11rem_1fr] sm:gap-6">
                <dt className="label-mono self-start pt-0.5 normal-case [overflow-wrap:anywhere]">{t.name}</dt>
                <dd className="text-caption font-normal text-muted-foreground">{t.description.split("\n\n")[0].replace(/\n/g, " ")}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-4 text-muted-foreground">{c.toolsDown}</p>
        )}
      </section>

      <section aria-labelledby="try-h" className="mt-12">
        <h2 id="try-h" className="text-h2">
          {c.ask}
        </h2>
        <ul className="mt-4 flex list-disc flex-col gap-3 pl-5 marker:text-muted-foreground">
          {c.examples.map((e) => (
            <li key={e} className="text-muted-foreground">
              {e}
            </li>
          ))}
        </ul>
      </section>
      </div>
    </div>
  );
}

function Client({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="mt-6 rounded-lg border bg-card p-5 sm:p-6">
      <h2 className="text-lg font-semibold tracking-[-0.01em]">{name}</h2>
      <div className="mt-2 flex flex-col gap-3 text-muted-foreground [&_b]:font-medium [&_b]:text-foreground">{children}</div>
    </section>
  );
}

function Code({ children, copy }: { children: string; copy: { label: string; done: string } }) {
  return (
    <div className="flex items-start gap-2 rounded-md border bg-muted p-3">
      <pre className="min-w-0 flex-1 font-mono text-caption whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">
        <code className="select-all">{children}</code>
      </pre>
      <CopyButton text={children} label={copy.label} done={copy.done} />
    </div>
  );
}
