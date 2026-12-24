"use client";

import { useState } from "react";
import { browserStorage } from "./storage";

const KEY = "taken-before"; // the recommended courses the student took before this plan, one entry per group (lib/plan-rows groupKey)

function read(): string[] {
  try {
    const raw: unknown = JSON.parse(browserStorage().getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string" && x.length < 200).slice(-500) : [];
  } catch {
    return [];
  }
}

/** "I've taken them": which recommended courses the student already had. It stays in this browser. `just`: said in this visit, by course. */
export function useTaken() {
  const [taken, setTaken] = useState(() => new Set(read()));
  const [just, setJust] = useState<{ code: string; groups: string[] }[]>([]);
  function keep(next: Set<string>) {
    setTaken(next);
    try {
      browserStorage().setItem(KEY, JSON.stringify([...next]));
    } catch {
      // it holds for this visit
    }
  }
  return {
    taken,
    just,
    mark(code: string, groups: string[]) {
      keep(new Set([...taken, ...groups]));
      setJust([...just.filter((x) => x.code !== code), { code, groups }]);
    },
    unmark(groups: string[]) {
      keep(new Set([...taken].filter((g) => !groups.includes(g))));
      setJust(just.filter((x) => !x.groups.some((g) => groups.includes(g))));
    },
  };
}
