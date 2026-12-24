import { compassLayout, compassScene, stillView, unpackCourses } from "@/lib/compass";
import type { CompassLiveProps } from "./island";
import { CompassStill } from "./still";

/** The server's pictures of the compass, one for computers and one for phones: the children of CompassIsland. */
export function CompassStills({ pack, departments, limits, best, results, id = "compass" }: Pick<CompassLiveProps, "pack" | "departments" | "limits" | "best" | "results"> & { id?: string }) {
  const layout = compassLayout(unpackCourses(pack), departments, limits);
  return (
    <>
      <CompassStill id={`${id}-w`} scene={compassScene(layout, stillView(layout, "desktop", best, results))} className="hidden h-auto w-full overflow-visible lg:block" />
      <CompassStill id={`${id}-n`} scene={compassScene(layout, stillView(layout, "phone", best, results))} className="block h-auto w-full lg:hidden" />
    </>
  );
}
