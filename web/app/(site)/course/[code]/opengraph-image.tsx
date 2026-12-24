import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";
import { ApiError, getThresholds, lookupCourse } from "@/lib/api/client";
import { BETA, BETA_PLATE } from "@/lib/beta";
import { BRAND, MARK } from "@/lib/brand";
import { shareFacts, shareNumbers } from "@/lib/share-image";

// CRS-12: the share card for a course link (Discord, Messenger, Reddit). One URL for both languages, so English only.
// Only values the API has are drawn (CAT-11): a missing ECTS or grade leaves its block out. An API failure is a 5xx and an
// unknown course a 404, never a placeholder card: ImageResponse caches for a year by default, so the card is cached for an
// hour instead (the stats change with each release). proxy.ts lets /course/CODE/opengraph-image-<hash> past its year check.
export const alt = "DTU Compass course";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// ImageResponse needs font files (it can't use next/font); assets/fonts holds them with their licences (OFL).
const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));
const [outfitLight, outfitSemiBold, interSemiBold] = await Promise.all([font("Outfit-Light.ttf"), font("Outfit-SemiBold.ttf"), font("Inter-SemiBold.ttf")]);

const LARGE = { fontSize: 72, lineHeight: "72px", letterSpacing: "-0.025em" };
const SMALL = { fontSize: 40, lineHeight: "48px", letterSpacing: "-0.015em", color: BRAND.inkSoft };

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const course = await lookupCourse((await params).code.toUpperCase(), undefined); // an API failure throws: a 5xx, never cached
  if (course instanceof ApiError) notFound();
  const facts = shareFacts(course);
  const numbers = shareNumbers(course, (await getThresholds()).minShareN);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: BRAND.white, color: BRAND.ink, padding: 64, fontFamily: "Outfit", fontWeight: 600 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
            <div style={{ display: "flex", background: BRAND.well, borderRadius: 13.5, padding: "13.5px 27px", fontFamily: "Inter", fontSize: 33.75, lineHeight: "49.5px" }}>{course.code}</div>
            {facts && <div style={SMALL}>{facts}</div>}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
            <svg width="45" height="45" viewBox={`0 0 ${MARK.box} ${MARK.box}`}>
              <circle cx="16" cy="16" r={MARK.ring.r} fill="none" stroke={BRAND.ink} strokeWidth={MARK.ring.width} />
              <path d={MARK.red} fill={BRAND.red} />
              <path d={MARK.dark} fill={BRAND.ink} />
            </svg>
            <div style={{ display: "flex", gap: 7, fontSize: 30.8, lineHeight: "39px", letterSpacing: "-0.005em" }}>
              <span style={{ fontWeight: 300 }}>DTU</span>
              <span>Compass</span>
            </div>
            {BETA && (
              <div style={{ display: "flex", justifyContent: "center", position: "relative", marginLeft: 5, width: BETA_PLATE.w * 1.4, height: BETA_PLATE.h * 1.4 }}>
                <svg width={BETA_PLATE.w * 1.4} height={BETA_PLATE.h * 1.4} viewBox={`0 0 ${BETA_PLATE.w} ${BETA_PLATE.h}`} style={{ position: "absolute", left: 0, top: 0 }}>
                  <path d={BETA_PLATE.short} stroke={BRAND.inkSoft} />
                  <path d={BETA_PLATE.long} stroke={BRAND.ink} />
                  <path d={BETA_PLATE.plate} fill="none" stroke={BRAND.ink} />
                  <path d={BETA_PLATE.mark} fill={BRAND.red} />
                </svg>
                <div style={{ marginTop: 14, fontSize: BETA_PLATE.word.size * 1.4, lineHeight: "23px" }}>Beta</div>
              </div>
            )}
          </div>
        </div>
        {/* lineClamp works on display: block only */}
        <div style={{ ...LARGE, display: "block", lineClamp: 3 }}>{course.title_en ?? course.title_da ?? course.code}</div>
        {typeof numbers === "string" ? (
          <div style={SMALL}>{numbers}</div>
        ) : (
          <div style={{ display: "flex", gap: 72 }}>
            {numbers.map((n) => (
              <div key={n.label} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={LARGE}>{n.value}</div>
                <div style={SMALL}>{n.label}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Outfit", data: outfitLight, weight: 300 },
        { name: "Outfit", data: outfitSemiBold, weight: 600 },
        { name: "Inter", data: interSemiBold, weight: 600 },
      ],
      headers: { "cache-control": "public, max-age=3600" },
    },
  );
}
