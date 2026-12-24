import { CoursePage, courseMetadata } from "../course-page";

/** DTU's own text about the course: /course/02105/official. */
export async function generateMetadata({ params }: PageProps<"/course/[code]/official">) {
  return courseMetadata({ code: (await params).code, tab: "official" });
}

export default async function Page({ params }: PageProps<"/course/[code]/official">) {
  return <CoursePage code={(await params).code} tab="official" />;
}
