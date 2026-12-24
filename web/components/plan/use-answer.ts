"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { Failed } from "@/app/(site)/plan/actions";

type Answer<T> = { key: string; value: T | Failed };

/**
 * The answer to a question that changes: `key` names it (null: nothing to ask), `ask` puts it. Null while it is on its way:
 * an answer belongs to its question, so one that comes late is never shown under another (PLAN-07). `again` asks once more.
 * `wait`: ms before asking, while someone types.
 */
export function useAnswer<T>(key: string | null, ask: () => Promise<T | Failed>, wait = 0): { answer: T | Failed | null; last: T | Failed | null; again: () => void } {
  const [answer, setAnswer] = useState<Answer<T> | null>(null);
  const [turn, setTurn] = useState(0);
  const put = useEffectEvent(ask);
  useEffect(() => {
    if (key === null) return;
    let gone = false;
    const timer = setTimeout(async () => {
      const value = await put().catch((): Failed => ({ error: "unavailable" }));
      if (!gone) setAnswer({ key, value });
    }, wait);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [key, turn, wait]);
  return {
    answer: answer && answer.key === key ? answer.value : null,
    last: answer?.value ?? null,
    again: () => {
      setAnswer(null);
      setTurn((n) => n + 1);
    },
  };
}
