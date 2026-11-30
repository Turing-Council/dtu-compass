# Load test (PERF-01, PERF-02)

`perf.js` is a [k6](https://k6.io) script that fires a weighted mix of requests at a fixed arrival rate
and fails if PERF-02 is missed. The M1 exit criterion (`02-architecture.md` §13) is: **PERF-02 holds at
1,000 requests/s with one node drained**. That run is a **maintainer step against a non-production
target** (staging or a purpose-built stack); this script was only smoke-tested locally at 5 requests/s.

## Run

```sh
k6 run -e RATE=50 -e DURATION=2m scripts/load/perf.js
# or without installing k6
docker run --rm -i -v "$PWD/scripts/load:/s:ro" grafana/k6:1.4.2 run -e RATE=50 -e DURATION=2m /s/perf.js
```

| Variable | Default | Meaning |
|---|---|---|
| `BASE_URL` | `http://localhost:3000` | The web (course and search pages). Unless `API_URL` is set, also the api. |
| `API_URL` | `http://localhost:8000` if `BASE_URL` is unset, else `BASE_URL` | The api (`/api/v1/*`, `/mcp/public`). Locally the web and the api are on different ports; behind one host they share it. |
| `RATE` | `5` | Requests per second (`constant-arrival-rate`, so slow responses do not slow the test down). |
| `DURATION` | `30s` | How long. |
| `VUS`, `MAX_VUS` | `100`, `2000` | Pre-allocated and maximum virtual users. If k6 cannot keep up, `dropped_iterations` is > 0 and the run fails; raise them or generate load from more than one machine. |
| `MIX` | see below | `name=weight,...`; weights are relative, omitted names get 0. |

Inside Docker on macOS, reach a stack on the host with `host.docker.internal` (allowed by the guard below). The
api's `MCP_ALLOWED_HOSTS` must then list that host (`host.docker.internal:*`), or `/mcp/public` answers 421.

**Safety.** The script refuses to start unless both URLs are `localhost`, `127.0.0.1`, `[::1]` or
`host.docker.internal`. Anything else, `compass.turingcouncil.com` included, needs
`-e I_KNOW_THIS_IS_PRODUCTION=1`. Do not set it without the maintainers' agreement: this rate can take the
site down and trips Cloudflare rate limits and Sentry quotas. The script holds no secrets and calls public
endpoints only.

## The mix

| Name | Default weight | Request | Class (threshold) |
|---|---|---|---|
| `course_page` | 5 | `GET /course/{code}` (HTML) | page |
| `search_page` | 5 | `GET /search?q=...` (HTML) | page |
| `search_api` | 35 | `GET /api/v1/search_courses?query=...` (codes, prefixes, title words; no embedding) | catalogue, p95 < 150 ms |
| `get_courses` | 25 | `GET /api/v1/get_courses?codes=..&codes=..&codes=..&detail=stats` | catalogue, p95 < 150 ms |
| `mcp` | 15 | `POST /mcp/public` `tools/call` of `search_courses` or `get_courses` | catalogue, p95 < 150 ms |
| `semantic` | 10 | `GET /api/v1/search_courses?mode=semantic&query=<free text>` | semantic, p95 < 400 ms |
| `recommend` | 5 | `POST /api/v1/recommend_courses` with a long `interests_text` (about 1,100 characters) | semantic, p95 < 400 ms |

Every class also has an error-rate threshold of < 1%. Pages have only a loose latency guard (p95 < 2 s):
they are PERF-03, cached by the CDN, and belong in a browser measurement, not here.

**Where the numbers come from.** There is no measured mix yet. They are the planning assumptions in
`02-architecture.md` §9: the CDN serves about 60% of the 1,000 requests/s, so about 400 requests/s reach the
origin; of those the semantic share is at most 15% (60 per second, the PERF-02 figure); recommender texts
are long (capped at 256 tokens, 80-150 ms of CPU each). The default mix puts 15% in `semantic` + `recommend`
and 10% in HTML pages (CDN misses and uncacheable routes); the rest is catalogue reads over REST and MCP.
**Replace it with the real mix once the v1 access-log analysis (`webhost_access_logs_analyzer.py`, §9
"Measure first") exists**, e.g. `-e MIX=search_api=40,get_courses=30,mcp=10,semantic=10,recommend=5,course_page=5`.

Because the CDN is not in the test, `RATE` is origin traffic. For the design burst use `RATE=400` to match
§9 (60 semantic/s), or `RATE=1000` to also stress the origin as if the CDN did nothing, where the same mix is
150 semantic/s and is expected to need more CPU than budgeted; lower the `semantic` and `recommend` weights
to keep it at 60/s.

Semantic and recommend requests use a fresh text every call, because the api caches query embeddings and a
repeated text would only measure the cache. Needs a release with embeddings and the model present on the
target. Without them `semantic` still answers 200 (falling back to title matching, so its latency means
nothing) and `recommend` answers 503 and counts as an error: set `recommend=0` and read the semantic numbers
as void.

## Running the 1,000 requests/s test (maintainers)

1. Use a staging or throwaway stack sized like production, seeded with a full release, with the production
   `API_WORKERS` and models. Drain one node (stop its api and web, or remove it from the tunnel) before the run, so the result
   also proves N+1 redundancy.
2. `API_RATE_LIMIT_PER_MINUTE` must be unset or allow-list the load generator (`API_RATE_ALLOWLIST_CIDRS`), else
   one source address gets 429s. Cloudflare and WAF rate rules need the same treatment (or test the origin directly).
3. One k6 process on a laptop will not make 1,000 requests/s with long responses; run it on a cloud VM
   close to the target, with raised file-descriptor limits, and watch `dropped_iterations`.
4. Ramp: run at `RATE=100`, `400`, then `1000`, each for at least 5 minutes, and record api CPU, memory
   per worker and Postgres load next to the k6 summary.
5. Put the result and the node sizes in the PR or issue that closes the M1 exit criterion.
