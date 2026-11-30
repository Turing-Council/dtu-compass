/**
 * Pages the CDN caches under the tag `release` (02-architecture §4.6): publish and rollback purge it
 * (backend/dtuca/pipeline/cdn.py). Only the routes the CDN rule caches: never `/plan`, `/s/*` or anything
 * per-user, and `/p/*` carries `plan-{id}` instead. `/da/…` is the same route, tagged before the rewrite strips it.
 */
export const RELEASE_TAGGED_SOURCES = ["course", "templates"].flatMap((r) => [`/${r}/:path*`, `/da/${r}/:path*`]);

export const RELEASE_TAG_HEADERS = RELEASE_TAGGED_SOURCES.map((source) => ({
  source,
  headers: [{ key: "Cache-Tag", value: "release" }],
}));
