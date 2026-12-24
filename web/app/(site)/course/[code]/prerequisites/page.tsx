import { CoursePage, courseMetadata } from "../course-page";

/** What you need before the course, what it opens and what it overlaps with: /course/02105/prerequisites. */
export async function generateMetadata({ params }: PageProps<"/course/[code]/prerequisites">) {
  return courseMetadata({ code: (await params).code, tab: "prerequisites" });
}

export default async function Page({ params }: PageProps<"/course/[code]/prerequisites">) {
  return <CoursePage code={(await params).code} tab="prerequisites" />;
}
