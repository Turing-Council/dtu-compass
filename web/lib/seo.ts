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

export const OG_LOCALE: Record<Locale, string> = { en: "en_GB", da: "da_DK" };

/** The site-wide share image (app/opengraph-image.png), repeated where a page sets its own `openGraph`, which replaces the layout's. */
export const OG_IMAGE = { url: "/opengraph-image.png", width: 1200, height: 630, alt: "DTU Compass" };
