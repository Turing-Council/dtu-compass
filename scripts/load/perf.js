// k6 load test for PERF-01 / PERF-02 (docs/rebuild/01-requirements.md; mix and method: scripts/load/README.md).
// k6 run -e RATE=50 -e DURATION=2m scripts/load/perf.js
import http from "k6/http";
import { check } from "k6";

const WEB = (__ENV.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
// Locally the web (3000) and the api (8000) are separate; behind one host (staging, production) API_URL = BASE_URL.
const API = (__ENV.API_URL || (__ENV.BASE_URL ? WEB : "http://localhost:8000")).replace(/\/+$/, "");

// Safety: only loopback unless the caller says it is a deliberate run against production.
for (const url of [WEB, API]) {
  const m = url.match(/^https?:\/\/([^/?#]+)/);
  const host = m ? m[1].replace(/:\d+$/, "") : "";
  if (!m || host.includes("@") || !["localhost", "127.0.0.1", "[::1]", "host.docker.internal"].includes(host)) {
    if (__ENV.I_KNOW_THIS_IS_PRODUCTION !== "1") {
      throw new Error(
        `Refusing to load-test ${url}: not a local address. A load test at this rate can take a real site down ` +
          "(and trips Cloudflare rate limits and Sentry quotas). Point BASE_URL at a non-production stack, or set " +
          "I_KNOW_THIS_IS_PRODUCTION=1 if the maintainers agreed to this exact run.",
      );
    }
  }
}

// Percent weights per scenario (need not sum to 100). Defaults: 02-architecture §9 assumptions, see the README.
const DEFAULT_MIX = "course_page=5,search_page=5,search_api=35,get_courses=25,mcp=15,semantic=10,recommend=5";
const mix = Object.fromEntries(
  (__ENV.MIX || DEFAULT_MIX).split(",").map((kv) => {
    const [k, v] = kv.split("=");
    return [k.trim(), Number(v)];
  }),
);
const KNOWN = ["course_page", "search_page", "search_api", "get_courses", "mcp", "semantic", "recommend"];
for (const [k, v] of Object.entries(mix)) if (!KNOWN.includes(k) || !(v >= 0)) throw new Error(`bad MIX entry ${k}=${v}; names: ${KNOWN.join(", ")}`);
const total = Object.values(mix).reduce((a, b) => a + b, 0);
if (!(total > 0)) throw new Error("MIX has no weight");

export const options = {
  scenarios: {
    mix: {
      executor: "constant-arrival-rate",
      rate: Number(__ENV.RATE || 5),
      timeUnit: "1s",
      duration: __ENV.DURATION || "30s",
      preAllocatedVUs: Number(__ENV.VUS || 100),
      maxVUs: Number(__ENV.MAX_VUS || 2000),
    },
  },
  thresholds: {
    // PERF-02: catalogue reads p95 < 150 ms, free-text / embedding p95 < 400 ms; errors < 1% (our reading of "healthy").
    "http_req_duration{class:catalogue}": ["p(95)<150"],
    "http_req_duration{class:semantic}": ["p(95)<400"],
    "http_req_failed{class:catalogue}": ["rate<0.01"],
    "http_req_failed{class:semantic}": ["rate<0.01"],
    "http_req_failed{class:page}": ["rate<0.01"],
    // Loose guard only: HTML pages are PERF-03 (CDN-cached, measured in the browser), not PERF-02.
    "http_req_duration{class:page}": ["p(95)<2000"],
    dropped_iterations: ["count==0"], // otherwise the generator did not reach RATE: raise VUS / MAX_VUS or add k6 machines
  },
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "p(99)", "max"],
};

// Real codes from the demo seed (infra/seed/demo-courses.txt); they exist in the production catalogue too.
const CODES = ["02105", "01005", "02369", "02443", "01034", "01617", "01904", "02138", "02155", "02452", "41936", "12950"];
const QUERIES = ["02105", "0210", "algorithms", "machine learning", "signal", "mathematics", "chemistry", "statistik", "programming", "02", "wind energy"];
const TOPICS = [
  "how encryption works", "forecasting with time series", "designing wind turbines", "learning to build web applications",
  "understanding quantum mechanics", "analysing large networks", "robotics and control", "medical imaging methods",
  "optimisation for logistics", "sustainable energy systems", "natural language processing", "embedded systems programming",
  "probability and statistics for data science", "chemical process design", "human computer interaction", "cloud infrastructure and security",
];
const EXTRAS = ["in practice", "with projects", "for beginners", "at an advanced level", "with exercises", "in English", "related to biology", "for industry"];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
// Fresh text every call: the api caches query embeddings, so a repeated text would measure the cache.
const fresh = () => `${pick(TOPICS)} ${pick(EXTRAS)} ${Math.floor(Math.random() * 1e6)}`;
// About 1,100 characters (the api embeds the first 256 tokens, max 2,000 characters): a student pasting a long description.
const longText = () =>
  Array.from({ length: 8 }, () => `I would like to learn ${fresh()}. I liked first-year mathematics and programming and want to mix theory with practical work.`).join(" ");

const JSON_H = { "content-type": "application/json", accept: "application/json, text/event-stream" };
const tag = (cls, name) => ({ tags: { class: cls, name } });
const ok = (r, what) => check(r, { [`${what} 200`]: (x) => x.status === 200 });
const mcp = (name, args) =>
  http.post(`${API}/mcp/public`, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), {
    headers: JSON_H,
    ...tag("catalogue", "mcp tools/call"),
  });

const scenarios = {
  course_page: () => ok(http.get(`${WEB}/course/${pick(CODES)}`, tag("page", "course page")), "course page"),
  search_page: () => ok(http.get(`${WEB}/search?q=${encodeURIComponent(pick(QUERIES))}`, tag("page", "search page")), "search page"),
  search_api: () => ok(http.get(`${API}/api/v1/search_courses?query=${encodeURIComponent(pick(QUERIES))}`, tag("catalogue", "search_courses")), "search_courses"),
  get_courses: () => {
    const codes = [pick(CODES), pick(CODES), pick(CODES)].map((c) => `codes=${c}`).join("&");
    return ok(http.get(`${API}/api/v1/get_courses?${codes}&detail=stats`, tag("catalogue", "get_courses")), "get_courses");
  },
  mcp: () => {
    const r = Math.random() < 0.5 ? mcp("search_courses", { query: pick(QUERIES) }) : mcp("get_courses", { codes: [pick(CODES), pick(CODES)] });
    return check(r, { "mcp 200, no tool error": (x) => x.status === 200 && !x.body.includes('"isError":true') });
  },
  semantic: () => ok(http.get(`${API}/api/v1/search_courses?mode=semantic&query=${encodeURIComponent(fresh())}`, tag("semantic", "search_courses semantic")), "semantic search"),
  recommend: () =>
    ok(http.post(`${API}/api/v1/recommend_courses`, JSON.stringify({ interests_text: longText(), basket_codes: [pick(CODES)] }), { headers: JSON_H, ...tag("semantic", "recommend_courses long text") }), "recommend"),
};

export default function () {
  let x = Math.random() * total;
  for (const [name, w] of Object.entries(mix)) if ((x -= w) < 0) return scenarios[name]();
}
