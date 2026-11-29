import { CoursePage, courseMetadata } from "./course-page";

// Lower-case codes are redirected to the upper-case URL in proxy.ts.
export async function generateMetadata({ params }: PageProps<"/course/[code]">) {
  return courseMetadata((await params).code);
}

export default async function Page({ params, searchParams }: PageProps<"/course/[code]">) {
  const term = (await searchParams).term;
  return <CoursePage code={(await params).code} term={typeof term === "string" ? term : undefined} />;
}
