"use client";

import { CourseMenu } from "@/components/course-menu";
import { SaveButton } from "@/components/save-button";
import { changed } from "@/lib/search-filters";
import { useLive } from "./live";

const links = () => document.querySelectorAll<HTMLElement>("#results [data-card-link]");
const title = () => document.getElementById("list-title");

/** The corner of a card: the menu with everything you can do with a course, and the bookmark. */
export function CardActions({ code, name, periods, gone, official }: { code: string; name: string; periods: string[]; gone: boolean; official: string }) {
  const { menu, parts, state, change } = useLive();
  // The course that takes this place in the list gets the focus.
  const focus = (i: number) => (links()[Math.min(i, links().length - 1)] ?? title())?.focus({ preventScroll: true });
  const place = () => [...document.querySelectorAll<HTMLElement>("#results [data-card-menu]")].findIndex((b) => b.dataset.cardMenu === code);
  const list = {
    // In a list it joins the courses there; else it starts one.
    like: () => change((now) => (now.like ? changed(now, { like: [...now.like, code] }) : { like: [code] }), { scroll: true, then: () => title()?.focus({ preventScroll: true }) }),
    ...(state.like && {
      hide(then: () => void) {
        const at = place();
        change((now) => changed(now, { not: [...(now.not ?? []), code] }), {
          then: () => {
            focus(at);
            then();
          },
        });
      },
      show: () => change((now) => changed(now, { not: (now.not ?? []).filter((c) => c !== code) }), { then: () => focus(Math.max(0, place())) }),
    }),
  };
  return (
    <>
      <span data-js="" className="contents">
        <CourseMenu code={code} title={name} periods={periods} gone={gone} official={official} s={menu} tag={parts.tag} base={parts.base} list={list} bar />
      </span>
      <SaveButton code={code} labels={parts} />
    </>
  );
}
