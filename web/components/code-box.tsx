import { CopyButton } from "@/components/copy-button";

/**
 * Something to copy: an address, a command (`line`) or a file or a message (`block`). A line never wraps, because that would
 * look like two commands: it scrolls sideways, also by keyboard. `wrap`: a message for an assistant, which is running text.
 */
export function CodeBox({ text, copy, copied, kind = "line", wrap }: { text: string; copy: string; copied: string; kind?: "line" | "block"; wrap?: boolean }) {
  return (
    <div className={`flex min-w-0 rounded-md bg-muted ${kind === "line" ? "min-h-13 items-center gap-2.5 py-2 pr-2 pl-3.5" : "flex-col items-start gap-2.5 p-3.5"}`}>
      {/* What scrolls must be reachable by keyboard (WCAG 2.1.1). */}
      <pre tabIndex={wrap ? undefined : 0} className={`min-w-0 font-mono text-code ${kind === "line" ? "flex-1" : "max-w-full"} ${wrap ? "[overflow-wrap:anywhere] whitespace-pre-wrap" : "overflow-x-auto whitespace-pre"}`}>
        <code>{text}</code>
      </pre>
      <CopyButton text={text} label={copy} done={copied} size="sm" />
    </div>
  );
}
