import { CoursePage, courseMetadata } from "../course-page";

/** What students answered, and the results of every term: /course/02105/evaluations. */
export async function generateMetadata({ params }: PageProps<"/course/[code]/evaluations">) {
  return courseMetadata({ code: (await params).code, tab: "evaluations" });
}

export default async function Page({ params, searchParams }: PageProps<"/course/[code]/evaluations">) {
  const term = (await searchParams).term;
  return <CoursePage code={(await params).code} tab="evaluations" term={typeof term === "string" ? term : undefined} />;
}
