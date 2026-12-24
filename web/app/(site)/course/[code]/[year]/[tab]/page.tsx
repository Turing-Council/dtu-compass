import { notFound } from "next/navigation";
import { isTab, isYear } from "@/lib/course-path";
import { CoursePage, courseMetadata } from "../../course-page";

/** A tab of another year: /course/02105/2024-2025/evaluations. */
export async function generateMetadata({ params }: PageProps<"/course/[code]/[year]/[tab]">) {
  const { code, year, tab } = await params;
  if (!isYear(year) || !isTab(tab)) notFound();
  return courseMetadata({ code, year, tab });
}

export default async function Page({ params, searchParams }: PageProps<"/course/[code]/[year]/[tab]">) {
  const { code, year, tab } = await params;
  if (!isYear(year) || !isTab(tab)) notFound();
  const term = (await searchParams).term;
  return <CoursePage code={code} year={year} tab={tab} term={typeof term === "string" ? term : undefined} />;
}
