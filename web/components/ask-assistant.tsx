"use client";

import { useEffect, useState, type ReactNode } from "react";
import { getMe } from "@/lib/me";

/**
 * Entry point to the assistant (AGT-06) as a link. Where the page mounts the assistant launcher, a click opens it.
 * Elsewhere it goes to `href` (the public "connect your AI" page), or to `studentHref` (the planner, which has the
 * assistant) once `/api/auth/me` says this student has it. No request of its own: the answer is shared with the header.
 */
export function AskAssistant({ href, studentHref, className, children }: { href: string; studentHref?: string; className?: string; children: ReactNode }) {
  const [student, setStudent] = useState(false);
  useEffect(() => {
    void getMe().then((me) => setStudent(!!me?.user && me.assistant === true));
  }, []);
  return (
    <a
      href={student && studentHref ? studentHref : href}
      className={className}
      onClick={(e) => {
        const launcher = document.querySelector<HTMLButtonElement>('button[aria-controls="assistant-panel"]');
        if (!launcher) return;
        e.preventDefault();
        if (launcher.getAttribute("aria-expanded") !== "true") launcher.click();
      }}
    >
      {children}
    </a>
  );
}
