"use client";

import { useRef } from "react";
import { useLater } from "@/components/use-later";
import type { ReportStrings } from "./report-window";

const load = () => import("./report-window");

/** "Something wrong? Report a problem": the words are a button; its window is fetched when it is needed. */
export function ReportButton({ code, name, s, tag }: { code: string; name: string; s: ReportStrings & { prompt: string }; tag: string }) {
  const report = useLater(load);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      {s.prompt}{" "}
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        {...report.button}
        className="hit-pad rounded-xs font-semibold text-link underline-offset-4 hover:underline"
      >
        {s.open}
      </button>
      {report.Part && <report.Part open={report.open} onOpenChange={report.setOpen} button={button} code={code} name={name} s={s} tag={tag} />}
      {report.problem}
    </>
  );
}
