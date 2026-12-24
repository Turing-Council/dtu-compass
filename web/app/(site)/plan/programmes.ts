import { api } from "@/lib/api/client";
import type { Programme } from "@/lib/programme";

/** The MSc programmes with rules (PLAN-13, CAT-16) for the planner's picker; none when they can't be loaded. */
export const planProgrammes = (): Promise<Programme[]> =>
  api.datasetInfo().then(
    (d) => (d.programmes ?? []).map(({ code, name, intake_from }) => ({ code, name, intake_from })),
    () => [],
  );
