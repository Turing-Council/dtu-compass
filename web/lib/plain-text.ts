// Plain text from scraped HTML, for meta descriptions and JSON-LD (no framework imports: node:test loads it).
import sanitizeHtml from "sanitize-html";

/**
 * Strip every tag, decode the entities sanitize-html re-encodes (`&amp;` last, so `&amp;lt;` stays
 * literal), collapse whitespace, then truncate to `max` characters on a word boundary with an ellipsis.
 */
export function plainText(html: string | null | undefined, max = Infinity): string {
  if (!html) return "";
  const text = sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max * 0.6 ? cut.lastIndexOf(" ") : cut.length).trimEnd()}…`;
}
