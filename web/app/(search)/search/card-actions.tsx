"use client";

import { Ellipsis } from "lucide-react";
import { SaveButton } from "@/components/save-button";
import { fill } from "@/lib/format";
import { useLive } from "./live";
import { useLoaded } from "./use-loaded";

/** The corner of a card: the menu with everything you can do with a course, and the bookmark. */
export function CardActions({ code, title, periods }: { code: string; title: string; periods: string[] }) {
  const { s, parts } = useLive();
  const [Menu, load] = useLoaded(() => import("./card-menu").then((m) => m.CardMenu));
  const button = (
    <button
      type="button"
      data-js=""
      data-card-menu={code}
      aria-label={fill(s.actions, { code })}
      aria-haspopup="menu"
      onClick={Menu ? undefined : load}
      className="inline-flex size-(--control-sm) items-center justify-center rounded-md hover:bg-muted focus-visible:bg-card aria-expanded:bg-muted"
    >
      <Ellipsis aria-hidden strokeWidth={1.75} className="size-5" />
    </button>
  );
  return (
    <>
      {Menu ? <Menu trigger={button} code={code} title={title} periods={periods} /> : button}
      <SaveButton code={code} labels={parts} />
    </>
  );
}
