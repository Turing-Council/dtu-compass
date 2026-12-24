import { InfoPopover } from "@/components/info-popover";
import { BETA, BETA_PLATE as P } from "@/lib/beta";
import type { I18n } from "@/lib/i18n";

/**
 * "Beta" on a small plate of the big compass (lib/beta.ts). Its lines and the word are the text colour; `on="footer"` takes
 * the footer's colours. Under the pointer or the focus of a `.beta-button` the scale glides on (app/motion.css).
 * Every part here is nothing once `BETA` is false.
 */
export function BetaTag({ text, on = "page", hidden }: { text: string; on?: "page" | "footer"; hidden?: boolean }) {
  if (!BETA) return null;
  return (
    <svg viewBox={`0 0 ${P.w} ${P.h}`} className="relative -top-px h-7 w-12.5 shrink-0" fill="none" role={hidden ? undefined : "img"} aria-label={hidden ? undefined : text} aria-hidden={hidden}>
      {/* An inner svg cuts off what is outside its box: ticks come in at one side and leave at the other. */}
      <svg {...P.scale} viewBox={`${P.scale.x} ${P.scale.y} ${P.scale.width} ${P.scale.height}`}>
        <g className="beta-scale">
          <path d={P.short} className={on === "footer" ? "stroke-footer-foreground" : "stroke-muted-foreground"} />
          <path d={P.long} stroke="currentColor" />
        </g>
      </svg>
      <path d={P.plate} stroke="currentColor" />
      <path d={P.mark} className={on === "footer" ? "fill-footer-accent" : "fill-primary"} />
      <text x={P.word.x} y={P.word.y} fontSize={P.word.size} textAnchor="middle" fill="currentColor" className="font-heading font-semibold">
        {text}
      </text>
    </svg>
  );
}

/**
 * The header's tag: a press opens a small box that says what beta means. `id` must be unique on the page.
 * With larger text on a phone (less than 20em wide) the header's buttons need its place.
 */
export function BetaButton({ id = "beta-box", i18n: { t, href } }: { id?: string; i18n: Pick<I18n, "t" | "href"> }) {
  if (!BETA) return null;
  const b = t.beta;
  return (
    <InfoPopover id={id} label={b.title} aria={b.ask} trigger={<BetaTag text={b.tag} hidden />} triggerClassName="beta-button h-11 max-[20em]:hidden lg:h-10 lg:px-0.5">
      <p>{b.text}</p>
      {/* A plain link, as in the rest of the header: the router does not scroll when the address already ends in #beta. */}
      <a href={href("/help#beta")} className="hit-pad mt-2 inline-flex items-center rounded-xs font-semibold text-link underline-offset-4 hover:underline">
        {b.more}
      </a>
    </InfoPopover>
  );
}
