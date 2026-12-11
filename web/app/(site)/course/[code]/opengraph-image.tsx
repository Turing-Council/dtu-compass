import { ImageResponse } from "next/og";
import { ApiError, lookupCourse } from "@/lib/api/client";
import { ects, fixed } from "@/lib/format";
import { count } from "@/lib/i18n";

// CRS-12: the share card for a course link (Discord, Messenger, Reddit). One URL for both languages, so English only.
// Only values the API has are drawn (CAT-11): a missing ECTS or grade leaves its block out, and a course that can't be
// loaded gets the plain brand card. proxy.ts lets /course/CODE/opengraph-image-<hash> past its year check.
export const alt = "DTU Compass course";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const NAVY = "#030F4F";
const LAVENDER = "#C3C6EC";
// The brand mark (assets/brand/dtu-compass-mark.svg) without its rounded square.
const MARK = [
  ["#79238E", "M249.2,110.7Q256,106.8 262.8,110.7L302.3,133.5Q309,137.4 302.3,141.3L262.8,164.2Q256,168.1 249.2,164.2L209.7,141.3Q203,137.4 209.7,133.5Z"],
  ["#1FD082", "M367.8,229.3Q374.6,225.4 381.3,229.3L420.8,252.1Q427.6,256 420.8,259.9L381.3,282.7Q374.6,286.6 367.8,282.7L328.3,259.9Q321.5,256 328.3,252.1Z"],
  ["#2F3EEA", "M249.2,347.8Q256,343.9 262.8,347.8L302.3,370.7Q309,374.6 302.3,378.5L262.8,401.3Q256,405.2 249.2,401.3L209.7,378.5Q203,374.6 209.7,370.7Z"],
  ["#FC7634", "M130.7,229.3Q137.4,225.4 144.2,229.3L183.7,252.1Q190.5,256 183.7,259.9L144.2,282.7Q137.4,286.6 130.7,282.7L91.2,259.9Q84.4,256 91.2,252.1Z"],
  ["#FFFFFF", "M312.6,158.1Q314.5,154.7 311.6,157.3L225.1,233.9Q222.2,236.5 222.4,240.4L225.4,304.8Q225.6,308.7 227.5,305.3Z"],
  ["#C3C6EC", "M313.7,158.5Q314.5,154.7 312.6,158.1L227.5,305.3Q225.6,308.7 229,306.9L286.3,277.3Q289.8,275.5 290.6,271.7Z"],
] as const;

async function load(code: string) {
  try {
    const c = await lookupCourse(code.toUpperCase(), undefined);
    return c instanceof ApiError ? null : c;
  } catch {
    return null; // API down: the plain brand card, not a broken image
  }
}

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const course = await load((await params).code);
  const g = course?.stats?.grade;
  const stats: { label: string; value: string | null; n?: string }[] = [];
  if (course?.ects != null) stats.push({ label: "Credits", value: `${ects(course.ects)} ECTS` });
  if (g?.state === "ok" && g.avg_grade != null && g.students != null) {
    stats.push({ label: "Average grade", value: fixed(g.avg_grade, 1), n: `n = ${count(g.students, ["student", "students"])}` });
  }

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: NAVY, color: "#fff", padding: 72 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 32, fontWeight: 700 }}>
          <svg width="64" height="64" viewBox="0 0 512 512">
            {MARK.map(([fill, d]) => (
              <path key={fill} d={d} fill={fill} />
            ))}
          </svg>
          DTU Compass
        </div>
        {course ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ fontSize: 40, color: LAVENDER }}>{course.code}</div>
            <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2, lineClamp: 3 }}>{course.title_en ?? course.title_da ?? course.code}</div>
          </div>
        ) : (
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>Know the course before you sign up.</div>
        )}
        <div style={{ display: "flex", gap: 72 }}>
          {stats.map((s) => (
            <div key={s.label} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ fontSize: 24, color: LAVENDER }}>{s.label}</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 14 }}>
                <div style={{ fontSize: 56, fontWeight: 700 }}>{s.value}</div>
                {s.n && <div style={{ fontSize: 28, color: LAVENDER }}>{s.n}</div>}
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
