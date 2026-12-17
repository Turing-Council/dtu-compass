import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/info-page";
import { buttonVariants } from "@/components/ui/button-variants";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.help.title, description: t.help.description, alternates: alternates(locale, "/help") };
}

const VIDEO = "/video/compass-demo.mp4";
const POSTER = "/video/compass-demo.jpg";
const inPublic = (path: string) => existsSync(join(process.cwd(), "public", path));

/** I-6: "How to use DTU Compass": one short section per part of the app, each linking to it, and the tour's replay. */
export default async function HelpPage() {
  const { t, href } = await getI18n();
  const h = t.help;
  // VIDEO SLOT (I-6): the product video, once web/public/video/compass-demo.mp4 exists (its poster .jpg is optional). Until then nothing renders.
  const video = inPublic(VIDEO);
  return (
    <InfoPage eyebrow={h.eyebrow} title={h.h1} lead={h.lead}>
      {/* #tour starts the tour (components/tour-welcome.tsx). */}
      <a href={`${href("/search")}#tour`} className={`${buttonVariants({ variant: "secondary", size: "lg" })} mt-6`}>
        {t.tour.replay}
      </a>
      {video && (
        // Muted, no autoplay, nothing downloaded until played; the captions are burned in (no audio track at all).
        <video controls muted playsInline preload="none" poster={inPublic(POSTER) ? POSTER : undefined} aria-label={h.video} className="mt-10 aspect-video w-full rounded-lg border">
          <source src={VIDEO} type="video/mp4" />
        </video>
      )}
      {h.sections.map((sec) => (
        <section key={sec.id} id={sec.id} aria-labelledby={`${sec.id}-h`} className="mt-12 scroll-mt-4 border-t pt-6">
          <h2 id={`${sec.id}-h`} className="text-h2">
            {sec.title}
          </h2>
          <p className="mt-4 text-muted-foreground">{sec.body}</p>
          <Link href={href(sec.link[0])} className="mt-3 inline-flex min-h-6 items-center text-link underline pointer-coarse:min-h-11">
            {sec.link[1]}
          </Link>
        </section>
      ))}
    </InfoPage>
  );
}
