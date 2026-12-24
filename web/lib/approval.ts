// What an assistant asked for and what became of it (AGT-08), for components/approval-card.tsx and the page around it. No React.
import type { components } from "./api/schema";

export type Approval = components["schemas"]["ApprovalOut"];
/** `deleted`, `applied`, `rejected` and `stale` are the server's words; `closed`: someone already answered; `expired`: nobody did in time. */
export type Outcome = components["schemas"]["DecideApprovalOut"]["status"] | "closed" | "expired";

// The api names a program by its id ("oauth:<client>", "pat:<token>"), which the program can choose itself: only names we know are shown.
const KNOWN: [RegExp, string][] = [
  [/^oauth:claude\b/i, "Claude"],
  [/^oauth:(chatgpt|openai)\b/i, "ChatGPT"],
  [/^oauth:codex\b/i, "Codex"],
  [/^oauth:cursor\b/i, "Cursor"],
  [/^oauth:(vscode|vs-code)\b/i, "VS Code"],
];
export const programName = (clientId: string | null): string | null => KNOWN.find(([id]) => id.test(clientId ?? ""))?.[1] ?? null;

/** What a refused answer means for the request; null: it is still open and can be answered again. */
export const refusedOutcome = (code: string | undefined): Outcome | null => (code === "approval_closed" || code === "approval_not_found" ? "closed" : code === "approval_expired" ? "expired" : null);

/** A request that the list no longer has, and that was not answered here. */
export const goneOutcome = (a: Approval, now: Date): Outcome => (new Date(a.expires_at) <= now ? "expired" : "closed");

/** The requests on the page after asking again: the ones that were there stay in place, new ones go last. */
export const withNew = (shown: readonly Approval[], open: readonly Approval[]): Approval[] => [...shown, ...open.filter((a) => !shown.some((b) => b.approval_id === a.approval_id))];

// The same request can stand on the page, in the assistant and in the header's count: one answer closes all of them.
const ANSWERED = "approval-answered";
type Answered = { id: string; outcome: Outcome };
export const tellAnswered = (detail: Answered) => window.dispatchEvent(new CustomEvent(ANSWERED, { detail }));
export function onAnswered(listen: (a: Answered) => void): () => void {
  const hear = (e: Event) => listen((e as CustomEvent<Answered>).detail);
  window.addEventListener(ANSWERED, hear);
  return () => window.removeEventListener(ANSWERED, hear);
}
