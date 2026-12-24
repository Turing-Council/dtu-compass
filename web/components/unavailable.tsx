"use client";

import { ErrorMessage } from "@/components/error-message";

/** The catalogue or a page can't be shown right now: rendered by the route error boundaries (error.tsx), between header and footer. */
export function Unavailable({ error }: { error: unknown }) {
  return <ErrorMessage kind="unavailable" error={error} />;
}
