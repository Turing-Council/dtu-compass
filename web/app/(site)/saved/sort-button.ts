// What the sort button of /saved and its menu share (menus.tsx is its own chunk).
import { buttonVariants } from "@/components/ui/button-variants";
import type { Dict } from "@/lib/i18n";

/** The words of the sort menu on Home and /search (`sorting` in lib/i18n.ts), with "Last saved" among the names. */
export type SortWords = Dict["sorting"];

export const SORT_BUTTON = `${buttonVariants({ variant: "secondary" })} max-lg:h-(--control-md) max-lg:px-3 max-lg:text-detail lg:font-medium lg:text-detail lg:px-3.5`;
