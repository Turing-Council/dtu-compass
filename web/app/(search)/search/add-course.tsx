"use client";

import { type RefObject, useEffect, useState } from "react";
import CommandPalette, { type SearchStrings } from "@/components/command-palette";

/** "Add a course": the search window, where a press puts a course on the list. Loaded by its button, and open from the start. */
export function AddCourse({ reopen, has, onPick, prefix, s }: { reopen: RefObject<HTMLButtonElement | null>; has: string[]; onPick: (code: string) => void; prefix: string; s: SearchStrings }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const button = reopen.current;
    const show = () => setOpen(true);
    button?.addEventListener("click", show);
    return () => button?.removeEventListener("click", show);
  }, [reopen]);
  return <CommandPalette open={open} onOpenChange={setOpen} origin={null} prefix={prefix} s={s} pick={{ has, onPick }} />;
}
