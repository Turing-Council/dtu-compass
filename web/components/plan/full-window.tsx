"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "@/components/toast";
import { localSumText } from "@/lib/plan-words";
import { FullList } from "./full-list";
import type { WindowProps } from "./panel-window";
import { usePlannerState } from "./planner-context";
import { usePlanActions } from "./use-plan-actions";
import { useSignedOut } from "./use-signed-out";

/** "You already have 5 plans": `onRoom` goes on with what was started, once there is room for one more. */
export default function FullWindow({ onRoom, ...props }: WindowProps & { onRoom: () => void }) {
  const { w, locale, store, info, programmes, account, active, max, full, choices } = usePlannerState();
  const { deleteOne } = usePlanActions();
  const signedOut = useSignedOut();
  const [gone, setGone] = useState(false);
  const goOn = useEffectEvent(onRoom);
  useEffect(() => {
    if (gone && !full) goOn(); // the list is one shorter from the next render on
  }, [gone, full]);
  const openKey = account?.open ? `acct:${account.open.a.id}` : active?.id;
  const [plans] = useState(() =>
    choices
      .filter((c) => c.account === !!account)
      .map((c) => {
        const local = store.plans.find((p) => p.id === c.key);
        return { key: c.key, name: c.title, detail: local ? localSumText(w, local, info, programmes, locale) : null, open: c.key === openKey };
      }),
  );
  return (
    <FullList
      {...props}
      s={w}
      plans={plans}
      max={max}
      where={account ? "account" : "browser"}
      onDelete={async (key) => {
        const deleted = await deleteOne(key);
        if (deleted === true) setGone(true);
        else toast({ kind: "problem", text: deleted === "signedOut" ? signedOut() : w.deleteFailed });
      }}
    />
  );
}
