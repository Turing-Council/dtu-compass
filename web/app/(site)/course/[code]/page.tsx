import { CoursePage, courseMetadata } from "./course-page";

// The overview. Lower-case codes are redirected to the upper-case URL in proxy.ts.
export async function generateMetadata({ params }: PageProps<"/course/[code]">) {
  return courseMetadata({ code: (await params).code, tab: "overview" });
}

export default async function Page({ params, searchParams }: PageProps<"/course/[code]">) {
  const term = (await searchParams).term;
  return <CoursePage code={(await params).code} tab="overview" term={typeof term === "string" ? term : undefined} />;
}
