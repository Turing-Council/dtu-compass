"use client";

import { useSyncExternalStore } from "react";

function follow(changed: () => void) {
  addEventListener("online", changed);
  addEventListener("offline", changed);
  return () => {
    removeEventListener("online", changed);
    removeEventListener("offline", changed);
  };
}

/** Whether the browser has a connection right now (`useOnline` counts how often it came back). */
export const useConnected = () => useSyncExternalStore(follow, () => navigator.onLine, () => true);
