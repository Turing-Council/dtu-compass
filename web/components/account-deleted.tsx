"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

const Said = dynamic(() => import("./account-deleted-toast").catch(() => ({ default: () => null })), { ssr: false });
const never = () => () => {};

/** Home says it when somebody just deleted their account (ACC-04): the page they came from is about an account they no longer have. Needs a `<Toaster>` on the page. */
export function AccountDeleted(props: { text: string }) {
  const here = useSyncExternalStore(never, () => location.hash === "#account-deleted", () => false);
  return here ? <Said {...props} /> : null;
}
