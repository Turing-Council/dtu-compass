# Load test (PERF-01, PERF-02)

`perf.js` is a [k6](https://k6.io) script that fires a weighted mix of requests at a fixed arrival rate
and fails if PERF-02 is missed. The M1 exit criterion (`02-architecture.md` §13) is: **PERF-02 holds at
1,000 requests/s with one node drained**. That run is a **maintainer step against a non-production
target** (staging or a purpose-built stack); this script was only smoke-tested locally at 5 to 10 requests/s.

## Run

```sh
# k6 installed (web on :3000, api on :8000 on this machine)
k6 run -e RATE=50 -e DURATION=2m scripts/load/perf.js
# no k6: Docker on macOS or Windows (the host is host.docker.internal; on Linux use --network host and localhost)
docker run --rm -i -v "$PWD/scripts/load:/s:ro" grafana/k6:1.4.2 run \
  -e BASE_URL=http://host.docker.internal:3000 -e API_URL=http://host.docker.internal:8000 \
  -e RATE=50 -e DURATION=2m /s/perf.js
```

| Variable | Default | Meaning |
|---|---|---|
| `BASE_URL` | `http://localhost:3000` | The web (course and search pages). Unless `API_URL` is set, also the api. |
| `API_URL` | `http://localhost:8000` if `BASE_URL` is unset, else `BASE_URL` | The api (`/api/v1/*`, `/mcp/public`). **Locally the web (:3000) and the api (:8000) differ, so set both**; the script stops if `BASE_URL` ends in `:3000` and `API_URL` is unset. Behind one host (staging) `BASE_URL` alone is enough. |
| `RATE` | `5` | Total requests per second, all scenarios (`constant-arrival-rate`, so slow responses do not slow the test down). |
| `SEM_RATE` | `min(60, round(RATE * 0.15))` | Of `RATE`, the embedding requests per second (see below). |
| `DURATION` | `30s` | How long. |
| `VUS`, `MAX_VUS` | `100`, `2000` | Pre-allocated and maximum virtual users per scenario. If k6 cannot keep up, `dropped_iterations` is > 0 and the run fails; raise them or generate load from more than one machine. |
| `MIX` | see below | `name=weight,...` for the non-semantic traffic; weights are relative, omitted names get 0. |

Redirects are not followed (`maxRedirects: 0`), so a web that redirects to the public site fails the check
instead of sending the load there.

**Safety.** The script refuses to start unless both URLs are `localhost`, `127.0.0.1`, `[::1]` or
`host.docker.internal`. Anything else, `compass.turingcouncil.com` included, needs
`-e I_KNOW_THIS_IS_PRODUCTION=1`. Do not set it without the maintainers' agreement: this rate can take the
site down and trips Cloudflare rate limits and Sentry quotas. The script holds no secrets and calls public
endpoints only. The api's `MCP_ALLOWED_HOSTS` must list the target host (`host.docker.internal:*`, with the
port), or `/mcp/public` answers 421.

## What is measured

Two scenarios run side by side: `mixed` at `RATE - SEM_RATE` over the catalogue and page traffic, and
`semantic` at `SEM_RATE`. Semantic traffic is driven by rate, not weight, because PERF-02 is stated as "60
semantic queries/s sustained".

| Name | Share | Request | Class (threshold) |
|---|---|---|---|
| `course_page` | 5 | `GET /course/{code}` (HTML) | page |
| `search_page` | 5 | `GET /search?q=...` (HTML) | page |
| `search_api` | 40 | `GET /api/v1/search_courses?query=...` (codes, prefixes, title words; no embedding) | catalogue, p95 < 150 ms |
| `get_courses` | 30 | `GET /api/v1/get_courses?codes=..&codes=..&codes=..&detail=stats` | catalogue, p95 < 150 ms |
| `mcp` | 15 | `POST /mcp/public` `tools/call` of `search_courses` or `get_courses` | catalogue, p95 < 150 ms |
| `recommend_basket` | 5 | `POST /api/v1/recommend_courses` with `basket_codes` only (PERF-02 "recommender without free text") | catalogue, p95 < 150 ms |
| semantic, 1 of 3 | `SEM_RATE` | `GET /api/v1/search_courses?mode=semantic&query=<free text>` | semantic, p95 < 400 ms |
| semantic, 1 of 3 | `SEM_RATE` | `POST /mcp/public` `tools/call` `search_courses` with `mode: "semantic"` | semantic, p95 < 400 ms |
| semantic, 1 of 3 | `SEM_RATE` | `POST /api/v1/recommend_courses` with a long `interests_text` (about 1,100 characters) | semantic, p95 < 400 ms |

Also gated: the error rate of each class (< 1%), all checks (> 99%, which includes MCP tool errors: those
are HTTP 200 with `isError`, so the script parses the JSON-RPC result), and `dropped_iterations == 0`.
Pages have only a loose latency guard (p95 < 2 s): they are PERF-03, cached by the CDN, and belong in a
browser measurement. **p99 is reported in the summary, not gated** (the spec has none). **Plan writes
(PERF-02, p95 < 250 ms) are not covered**: they need sign-in, so they wait for M3; #144 stays open for that.

**Where the numbers come from.** There is no measured mix yet. They are the planning assumptions in
`02-architecture.md` §9: the CDN serves about 60% of the 1,000 requests/s, so about 400 requests/s reach the
origin; of those the semantic share is at most 15% (60 per second); recommender texts are long (capped at
256 tokens, 80-150 ms of CPU each). The mix gives 10% to HTML pages (CDN misses and uncacheable routes) and the
rest to catalogue reads over REST and MCP. **Replace it with the real mix once the v1 access-log analysis
(`webhost_access_logs_analyzer.py`, §9 "Measure first") exists**, for example
`-e MIX=search_api=45,get_courses=30,mcp=10,recommend_basket=5,course_page=5,search_page=5`.

**Requirement for the numbers to mean anything: test the origin directly.** The CDN caches REST GETs
(`s-maxage=300`), so a run through Cloudflare measures the cache, not the api. Point `BASE_URL` and `API_URL`
at the origin or a staging stack that bypasses the cache (and is not behind the Cloudflare rate rules).

Because the CDN is not in the test, `RATE` is origin traffic. For the design burst use `RATE=400` (60
semantic/s, as §9 assumes). `RATE=1000` stresses the origin as if the CDN did nothing: `SEM_RATE` is still 60,
which is the PERF-02 figure, not 15% of 1,000.

Semantic and recommend requests use a fresh text every call, because the api caches query embeddings and a
repeated text would only measure the cache. They need a release with embeddings and the model present on the
target. Without embeddings, semantic search still answers 200 (falling back to title matching, so its latency
means nothing), and both `recommend_*` scenarios answer 503 and count as errors: set `recommend_basket=0` in
`MIX` and read the semantic numbers as void.

## Running the 1,000 requests/s test (maintainers)

1. Use a staging or throwaway stack sized like production, seeded with a full release, with the production
   `API_WORKERS` and models. Drain one node (stop its api and web, or remove it from the tunnel) before the
   run, so the result also proves N+1 redundancy.
2. `API_RATE_LIMIT_PER_MINUTE` must be unset or allow-list the load generator (`API_RATE_ALLOWLIST_CIDRS`),
   else one source address gets 429s. Cloudflare and WAF rate rules need the same treatment, or test the
   origin directly (required above).
3. One k6 process on a laptop will not make 1,000 requests/s with long responses; run it on a cloud VM
   close to the target, with raised file-descriptor limits, and watch `dropped_iterations`.
4. Ramp: run `RATE=100`, `400`, then `1000` (`SEM_RATE` is 15 at 100 and 60 from 400 up), each for at least 5 minutes, and record api CPU, memory per worker and Postgres load next to the
   k6 summary.
5. Put the result and the node sizes in the PR or issue that closes the M1 exit criterion.
