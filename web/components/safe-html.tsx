import sanitizeHtml from "sanitize-html";
import { cn } from "@/lib/utils";

// Same allow-list as the ingest sanitiser (backend/dtuca/pipeline/parse/common.py), applied again on
// render so a bad row in the database can't inject markup (SEC-01). Server-only: sanitize-html never
// reaches the browser bundle.
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ["p", "br", "ul", "ol", "li", "b", "strong", "i", "em", "a"],
  allowedAttributes: { a: ["href"] },
  allowedSchemes: ["http", "https", "mailto"],
  transformTags: { a: sanitizeHtml.simpleTransform("a", { rel: "nofollow noopener noreferrer" }) },
};

export function sanitize(html: string): string {
  return sanitizeHtml(html, OPTIONS).trim();
}

/** Scraped DTU text (`*_untrusted`) as sanitised HTML. Renders nothing when it is empty after sanitising. */
export function SafeHtml({ html, lang, className }: { html: string | null | undefined; /** `textLang` of the text (lib/text-lang.ts). */ lang?: string; className?: string }) {
  const clean = html ? sanitize(html) : "";
  if (!clean) return null;
  return (
    <div
      lang={lang}
      className={cn(
        "max-w-prose [&_a]:text-link [&_a]:underline [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_p+p]:mt-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul,&_ol]:mt-2",
        className,
      )}
      // Sanitised above with an allow-list (SEC-01).
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
}
