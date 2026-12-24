"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import type { ReportStrings } from "./report-window";

const load = () => import("./report-window");
const ReportWindow = dynamic(load, { ssr: false });

/** "Something wrong? Report a problem": the words are a button; its window is fetched when it is needed. */
export function ReportButton({ code, name, s, tag }: { code: string; name: string; s: ReportStrings & { prompt: string }; tag: string }) {
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const soon = () => void load().catch(() => {});
  return (
    <>
      {s.prompt}{" "}
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        onPointerEnter={soon}
        onFocus={soon}
        onClick={() => {
          setWanted(true);
          setOpen(true);
        }}
        className="hit-pad rounded-xs font-semibold text-link underline-offset-4 hover:underline"
      >
        {s.open}
      </button>
      {wanted && <ReportWindow open={open} onOpenChange={setOpen} button={button} code={code} name={name} s={s} tag={tag} />}
    </>
  );
}
