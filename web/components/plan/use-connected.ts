"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

function follow(changed: () => void) {
  addEventListener("online", changed);
  addEventListener("offline", changed);
  return () => {
    removeEventListener("online", changed);
    removeEventListener("offline", changed);
  };
}

/** Whether the browser has a connection right now. */
export const useConnected = () => useSyncExternalStore(follow, () => navigator.onLine, () => true);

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
