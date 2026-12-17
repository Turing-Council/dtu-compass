import type { Metadata } from "next";
import Link from "next/link";
import { CourseTransition, TO_COURSE } from "@/components/motion/view-transition";
import { SAMPLE_COURSE } from "@/lib/sample-data";

export const metadata: Metadata = {
  title: "Styleguide · view transition",
  robots: { index: false, follow: false },
};

/**
 * The destination of the styleguide's card → course-hero view transition spike (docs/design/view-transitions.md):
 * a stand-in for the course page hero, with the same CourseTransition names as the card on /styleguide.
 */
export default function TransitionSpike() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 md:px-8">
      <Link href="/styleguide#motion-primitives" transitionTypes={[TO_COURSE]} className="text-caption text-link underline underline-offset-4 hover:no-underline">
        ← Back to the styleguide
      </Link>
      <div className="mt-8 flex flex-col gap-3">
        <CourseTransition code={SAMPLE_COURSE.code} part="code">
          <span className="label-mono w-fit rounded-md bg-muted px-2 py-1 text-muted-foreground">{SAMPLE_COURSE.code}</span>
        </CourseTransition>
        <CourseTransition code={SAMPLE_COURSE.code} part="title">
          <h1 className="w-fit text-h1">{SAMPLE_COURSE.title}</h1>
        </CourseTransition>
        <p className="max-w-prose text-muted-foreground">
          The code chip and the title came from the card: same element names, a `to-course` transition type on the link. Any other
          navigation (browser back, a plain link) just swaps the page.
        </p>
        {/* Cross-document view transition (a hard navigation): the bar under this link glides to the one on /styleguide. */}
        <a href="/styleguide#motion-primitives" className="relative w-fit text-caption text-link">
          Hard navigation back (plain &lt;a&gt;)
          <span aria-hidden className="vt-nav-current absolute inset-x-0 -bottom-1 h-0.5 bg-foreground" />
        </a>
      </div>
    </div>
  );
}
