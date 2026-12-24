"use client";

import { PlusIcon } from "lucide-react";
import { createContext, use } from "react";
import { buttonVariants } from "@/components/ui/button-variants";

/** Adds a course to the comparison; the rows are drawn on the server, so the press comes through here. */
export const AddToCompare = createContext<(code: string) => void>(() => {});

/** "+ Add" at the end of a row; on a phone only the plus. */
export function RowAdd({ code, word, label }: { code: string; word: string; label: string }) {
  const add = use(AddToCompare);
  return (
    <button type="button" aria-label={label} onClick={() => add(code)} className={`${buttonVariants({ variant: "secondary", size: "sm" })} max-lg:size-11 max-lg:px-0`}>
      <PlusIcon aria-hidden strokeWidth={1.75} className="max-lg:size-5!" />
      <span className="max-lg:sr-only">{word}</span>
    </button>
  );
}
