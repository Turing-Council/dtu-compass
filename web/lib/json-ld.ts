// schema.org objects for the pages (CRS-12). Pure, so node:test can load this file directly.

/** Turing Council, the publisher (site-wide). No WebSite/SearchAction: Google retired the sitelinks search box and /search is noindex. */
export const organizationLd = (site: string) => ({
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Turing Council",
  description: "The student council of DTU Compute, publisher of DTU Compass.",
  // No url: Turing Council's own homepage isn't recorded in the repo; add it here when known.
  logo: `${site}/icon-512.png`,
  sameAs: ["https://github.com/Turing-Council"],
});

/** BreadcrumbList: DTU Compass > `items` (a course page adds the course; a historical offering adds its year). `href` adds the locale prefix. */
export function breadcrumbLd(site: string, href: (path: string) => string, items: { name: string; path: string }[]) {
  const all = [{ name: "DTU Compass", path: "/" }, ...items];
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: all.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${site}${href(it.path)}` })),
  };
}
