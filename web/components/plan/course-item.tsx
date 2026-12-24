import type { ComponentProps, ReactNode } from "react";
import type { Issue } from "@/app/(site)/plan/actions";
import type { Item } from "@/lib/plan";
import { itemNotes } from "@/lib/plan-notes";
import { ectsText, fill, type Locale, type S } from "@/lib/plan-text";
import { type Info, itemShares, itemTerms } from "@/lib/plan-view";
import { PlanItem } from "./plan-item";

/** A course of a plan as it stands in one term: its ECTS there, its part of the degree and the notes that matter. */
export function CourseItem({
  item,
  term,
  info,
  issues,
  part,
  menu,
  onKeep,
  s,
  locale,
  ...props
}: {
  item: Item;
  term: string;
  info: Info;
  issues: Issue[];
  menu?: ReactNode;
  onKeep?: () => void;
  s: S;
  locale: Locale;
} & Partial<ComponentProps<typeof PlanItem>>) {
  const c = info[item.code];
  const share = itemShares(item, info).get(term);
  const size = c?.ects == null ? null : itemTerms(item, info).length > 1 && share != null ? fill(s.shareOf, { n: ectsText(share, locale), total: ectsText(c.ects, locale) }) : fill(s.ects, { n: ectsText(c.ects, locale) });
  return (
    <PlanItem
      code={item.code}
      detail={[size, part && s[`short_${part}`]].filter(Boolean).join(" · ")}
      title={c?.title ?? ""}
      part={part}
      notes={itemNotes(item, term, info, issues, s, locale).slice(0, 2)}
      look={item.suggested ? "suggested" : "plain"}
      keep={item.suggested && onKeep ? { label: s.addSuggestion, onKeep } : undefined}
      menu={menu}
      {...props}
    />
  );
}
