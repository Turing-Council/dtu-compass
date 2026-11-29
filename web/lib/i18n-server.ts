import { headers } from "next/headers";
import { type I18n, type Locale, makeI18n } from "./i18n";

/**
 * The request's locale, set by proxy.ts from the URL prefix (`/da/…` is Danish, everything else English).
 * It comes from the URL alone, never from a cookie or Accept-Language, so a CDN-cached page is the same
 * for every viewer of that URL (02-architecture §4.6, docs/design/README.md "Language").
 */
export async function getLocale(): Promise<Locale> {
  return (await headers()).get("x-locale") === "da" ? "da" : "en";
}

export async function getI18n(): Promise<I18n> {
  return makeI18n(await getLocale());
}
