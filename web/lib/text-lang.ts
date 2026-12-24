import { plainText } from "./plain-text.ts";

// Common words that only one of the two languages has.
const DANISH = /\p{L}*[æøå]\p{L}*|(?<![\p{L}])(se|dansk|og|af|til|det|der|ikke|eller|som|er|en|et|den|med|kan|skal|ved|fra|om|du|bliver|samt|kurset|undervisning|forelæsninger|eksamen|opgaver)(?![\p{L}])/giu;
const ENGLISH = /(?<![\p{L}])(the|and|of|to|is|are|with|or|be|will|this|that|from|by|course|as|an|on|exam|written|oral|lectures|exercises|project|knowledge|basic)(?![\p{L}])/giu;

/**
 * The language of a text by DTU, for its `lang` when that is not the language of the page (WCAG 3.1.2). DTU does not say
 * which it is: we read the English pages, and some teachers wrote in Danish there. Undefined when it is the page's own.
 */
export function textLang(html: string | null | undefined, page: "en" | "da"): "en" | "da" | undefined {
  const text = plainText(html);
  const lang = (text.match(DANISH)?.length ?? 0) > (text.match(ENGLISH)?.length ?? 0) ? "da" : "en";
  return lang === page ? undefined : lang;
}
