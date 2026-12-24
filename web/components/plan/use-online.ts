"use client";

import { useEffect, useState } from "react";

/** A number that goes up when the browser comes back online: whatever failed offline depends on it and runs again. */
export function useOnline(): number {
  const [online, setOnline] = useState(0);
  useEffect(() => {
    const onOnline = () => setOnline((n) => n + 1);
    addEventListener("online", onOnline);
    return () => removeEventListener("online", onOnline);
  }, []);
  return online;
}
