// What "Connect your AI" shows for one assistant (AGT-12). Pure, tested in tests/connect.test.mjs.
import type { ConnectClient, ConnectStep, ConnectSteps } from "./i18n";

/** Course data only (the public server), or the student's plans too (the signed-in server, OAuth). */
export type Access = "public" | "account";

/** `agent`: it can add the server itself when you send it a message. The names are brands, the same in both languages. */
export const CLIENTS: { id: ConnectClient; name: string; agent: boolean }[] = [
  { id: "claude", name: "Claude", agent: false },
  { id: "chatgpt", name: "ChatGPT", agent: false },
  { id: "claudeCode", name: "Claude Code", agent: true },
  { id: "codex", name: "Codex", agent: true },
  { id: "cursor", name: "Cursor", agent: true },
  { id: "vscode", name: "VS Code", agent: true },
];

type Params = Record<string, string | string[] | undefined>;

/** The choice in the address: `?client=codex&access=plans`. Anything unknown is the first assistant, course data only. */
export function choice(params: Params): { client: (typeof CLIENTS)[number]; access: Access } {
  return { client: CLIENTS.find((c) => c.id === params.client) ?? CLIENTS[0], access: params.access === "plans" ? "account" : "public" };
}

/** The address of a choice, without the parts that are the default. */
export function connectPath(client: ConnectClient, access: Access): string {
  const q = new URLSearchParams();
  if (client !== CLIENTS[0].id) q.set("client", client);
  if (access === "account") q.set("access", "plans");
  return q.size ? `/connect?${q}` : "/connect";
}

/** What to paste: the address, a command or a file. */
export function setupCode(client: ConnectClient, url: string): string {
  switch (client) {
    case "claudeCode":
      return `claude mcp add --transport http dtu-compass ${url}`;
    case "codex":
      return `codex mcp add dtu-compass --url ${url}`;
    case "cursor":
      return JSON.stringify({ mcpServers: { "dtu-compass": { url } } }, null, 2);
    case "vscode":
      return JSON.stringify({ servers: { "dtu-compass": { type: "http", url } } }, null, 2);
    default:
      return url;
  }
}

/** The steps for a choice, in order. With plans you sign in, and the last step asks about your plan. */
export function setupSteps(steps: ConnectSteps, askPlan: ConnectStep, access: Access): ConnectStep[] {
  return access === "account" ? [...steps.add, steps.signIn, askPlan] : [...steps.add, ...(steps.open ? [steps.open] : []), steps.ask];
}
