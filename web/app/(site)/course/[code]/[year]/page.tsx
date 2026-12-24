import { notFound } from "next/navigation";
import { isYear } from "@/lib/course-path";
import { CoursePage, courseMetadata } from "../course-page";

/** The course as it was in another year (CRS-01): /course/02105/2024-2025. */
export async function generateMetadata({ params }: PageProps<"/course/[code]/[year]">) {
  const { code, year } = await params;
  if (!isYear(year)) notFound();
  return courseMetadata({ code, year, tab: "overview" });
}

export default async function Page({ params, searchParams }: PageProps<"/course/[code]/[year]">) {
  const { code, year } = await params;
  if (!isYear(year)) notFound();
  const term = (await searchParams).term;
  return <CoursePage code={code} year={year} tab="overview" term={typeof term === "string" ? term : undefined} />;
}
