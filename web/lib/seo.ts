import type { Metadata } from "next";
import { localePath, type Locale } from "./i18n";

/**
 * `alternates` for a page: a self-referencing canonical in the page's own locale plus hreflang links to
 * both versions (and x-default = English). Paths are relative to `metadataBase`.
 */
export function alternates(locale: Locale, path: string): NonNullable<Metadata["alternates"]> {
  return {
    canonical: localePath(locale, path),
    languages: { en: localePath("en", path), da: localePath("da", path), "x-default": localePath("en", path) },
  };
}

/** The public origin; SITE_URL is read at build and run time (web/Dockerfile build arg). */
export const SITE = (process.env.SITE_URL || "http://localhost:3000").replace(/\/$/, "");

export const OG_LOCALE: Record<Locale, string> = { en: "en_GB", da: "da_DK" };

/** The site-wide share image (app/opengraph-image.png), repeated where a page sets its own `openGraph`, which replaces the layout's. */
export const OG_IMAGE = { url: "/opengraph-image.png", width: 1200, height: 630, alt: "DTU Compass, grades, workload and ratings for every DTU course" };

/** Page metadata with its own openGraph/twitter text (a page's openGraph replaces the layout's, so it repeats siteName and image). */
export function pageMetadata(locale: Locale, path: string, title: string, description: string): Metadata {
  const alt = alternates(locale, path);
  return {
    title,
    description,
    alternates: alt,
    openGraph: { title, description, type: "website", siteName: "DTU Compass", url: alt.canonical as string, locale: OG_LOCALE[locale], images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [OG_IMAGE.url] },
  };
}

