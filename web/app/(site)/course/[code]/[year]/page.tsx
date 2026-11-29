import { notFound } from "next/navigation";
import { CoursePage, courseMetadata } from "../course-page";

const YEAR = /^\d{4}-\d{4}$/;

/** A historical offering (CRS-01): /course/02105/2024-2025. */
export async function generateMetadata({ params }: PageProps<"/course/[code]/[year]">) {
  const { code, year } = await params;
  if (!YEAR.test(year)) notFound();
  return courseMetadata(code, year);
}

export default async function Page({ params, searchParams }: PageProps<"/course/[code]/[year]">) {
  const { code, year } = await params;
  if (!YEAR.test(year)) notFound();
  const term = (await searchParams).term;
  return <CoursePage code={code} year={year} term={typeof term === "string" ? term : undefined} />;
}
