import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import { listTools } from "@/lib/api/client";

export const metadata: Metadata = {
  title: "Connect your AI",
  description: "Use DTU Compass from Claude, ChatGPT, Cursor or VS Code: a public, read-only MCP server with DTU course data.",
};

const EXAMPLES = [
  "Which autumn MSc courses in machine learning have a light workload and no Friday classes?",
  "Compare 02450 and 02456: grades, pass rates and what students said.",
  "What do I need before I can take 02105, and what does it lead to?",
];

/** AGT-12: how to add the public MCP server to an AI client, and the tools it offers (live from the registry). */
export default async function ConnectPage() {
  const url = new URL("/mcp/public", process.env.SITE_URL || "http://localhost:3000").toString();
  const tools = await listTools().catch(() => null);

  return (
    // Same outer grid as every other page; the reading column stays narrow inside it.
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 md:py-14">
      <div className="max-w-3xl">
      <p className="label-mono text-muted-foreground">MCP · read-only · no account</p>
      <h1 className="mt-3 text-h1 text-balance">Connect your AI</h1>
      <p className="mt-4 text-muted-foreground">
        Use DTU Compass from your AI assistant: add it to Claude, ChatGPT, Cursor or VS Code and ask about DTU courses in your own words. Your assistant
        gets the same data as this site: grades, evaluations, schedules and prerequisites. It can only read course data;
        it needs no account and can&rsquo;t see or change anything of yours.
      </p>

      <div className="mt-8 flex items-center gap-3 rounded-lg border bg-card p-4">
        <div className="min-w-0 flex-1">
          <p className="label-mono text-muted-foreground">Server URL</p>
          <code className="mt-2 block font-mono text-body break-all select-all">{url}</code>
        </div>
        <CopyButton text={url} label="Copy URL" />
      </div>

      <Client name="Claude Code">
        <p>Run this in a terminal:</p>
        <Code>{`claude mcp add --transport http dtu-compass ${url}`}</Code>
      </Client>
      <Client name="Claude (desktop app and claude.ai)">
        <p>
          Open <b>Settings → Connectors → Add custom connector</b>, name it DTU Compass and paste the server URL.
        </p>
      </Client>
      <Client name="ChatGPT">
        <p>
          Open <b>Settings → Apps &amp; Connectors</b>, turn on developer mode under <b>Advanced settings</b>, then{" "}
          <b>Create</b> a connector with the server URL and no authentication. Custom connectors depend on your ChatGPT
          plan.
        </p>
      </Client>
      <Client name="Cursor">
        <p>
          Add this to <code className="font-mono">~/.cursor/mcp.json</code> (or <code className="font-mono">.cursor/mcp.json</code> in a project):
        </p>
        <Code>{JSON.stringify({ mcpServers: { "dtu-compass": { url } } }, null, 2)}</Code>
      </Client>
      <Client name="VS Code">
        <p>
          Add this to <code className="font-mono">.vscode/mcp.json</code>, then start the server from the file:
        </p>
        <Code>{JSON.stringify({ servers: { "dtu-compass": { type: "http", url } } }, null, 2)}</Code>
      </Client>

      <section aria-labelledby="tools-h" className="mt-12 border-t pt-6">
        <h2 id="tools-h" className="text-h2">
          Tools
        </h2>
        {tools ? (
          <dl className="mt-4 border-t">
            {tools.map((t) => (
              <div key={t.name} className="grid gap-1 border-b py-4 sm:grid-cols-[11rem_1fr] sm:gap-6">
                <dt className="font-mono text-caption">{t.name}</dt>
                <dd className="text-caption font-normal text-muted-foreground">{t.description.split("\n\n")[0].replace(/\n/g, " ")}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-4 text-muted-foreground">The tool list is not available right now. Try again in a minute.</p>
        )}
      </section>

      <section aria-labelledby="try-h" className="mt-12 border-t pt-6">
        <h2 id="try-h" className="text-h2">
          Things to ask
        </h2>
        <ul className="mt-4 flex flex-col gap-3">
          {EXAMPLES.map((e) => (
            <li key={e} className="border-l-2 pl-4 text-muted-foreground">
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
    <section className="mt-8 border-t pt-6">
      <h2 className="font-semibold">{name}</h2>
      <div className="mt-2 flex flex-col gap-3 text-muted-foreground [&_b]:font-medium [&_b]:text-foreground">{children}</div>
    </section>
  );
}

function Code({ children }: { children: string }) {
  return (
    <div className="flex items-start gap-2 rounded-md border bg-card p-3">
      <pre className="min-w-0 flex-1 font-mono text-caption whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">
        <code className="select-all">{children}</code>
      </pre>
      <CopyButton text={children} />
    </div>
  );
}
