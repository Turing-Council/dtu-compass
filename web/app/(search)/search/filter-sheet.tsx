"use client";

import { Button } from "@/components/ui/button";
import { Window } from "@/components/ui/dialog";
import { SelectField } from "@/components/ui/select-field";
import { countText } from "@/lib/format";
import { changed, clearChange, sortName } from "@/lib/search-filters";
import { sortChange, type SortKey, sortOf, SORTS } from "@/lib/search-params";
import { FilterSections } from "./filters";
import { useLive } from "./live";

/** The filters on a phone. They work at once, behind the sheet; the red button says how many courses are left and closes it. */
export default function FilterSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { s, sorting, view, change, total, slow, parts } = useLive();
  const now = sortOf(view);
  // One list for both directions: a turned order from the menu keeps its name here.
  const orders = (Object.keys(SORTS) as SortKey[]).filter((key) => key !== "relevance" || view.q);
  return (
    <Window
      kind="sheet"
      open={open}
      onOpenChange={onOpenChange}
      title={s.filters}
      closeLabel={s.close}
      contentClassName="block p-0 lg:p-0 max-lg:pb-0"
      footer={
        <div className="flex shrink-0 gap-2.5 border-t px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
          <Button variant="secondary" size="lg" onClick={() => change((state) => changed(state, clearChange(state)))}>
            {s.clearFilters}
          </Button>
          <Button size="lg" className="min-w-0 flex-1 px-3" onClick={() => onOpenChange(false)}>
            {slow ? s.searching : total ? countText(total, s.show, parts.tag) : s.none}
          </Button>
        </div>
      }
    >
      {!view.like && (
        <div className="border-t px-4 py-4">
          <SelectField
            label={sorting.by}
            closeLabel={s.close}
            placeholder={sorting.by}
            value={now.key}
            options={orders.map((key) => ({ value: key, label: sortName(key, key === now.key && now.reversed, sorting.names), detail: key === "best_value" ? sorting.goodValue : undefined }))}
            onValueChange={(key) => change((state) => changed(state, sortChange(state, key as SortKey)))}
          />
        </div>
      )}
      <FilterSections />
    </Window>
  );
}
