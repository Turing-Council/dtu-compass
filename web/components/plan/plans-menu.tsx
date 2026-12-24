"use client";

import type { ReactElement } from "react";

/**
 * The student's plans behind the plan's name: switch, new, delete, undo and redo. The plan's head passes the name as
 * `trigger`. It gives back only the trigger for now.
 */
export function PlansMenu({ trigger }: { trigger: ReactElement }) {
  return trigger;
}
