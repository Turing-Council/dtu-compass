#!/usr/bin/env bash
# Post-deploy smoke test (02-architecture §9.1): scripts/smoke.sh https://compass.turingcouncil.com
# Optional: EXPECT_RELEASE=<id> also checks the live release id. Needs curl and python3.
set -uo pipefail
base="${1:?usage: scripts/smoke.sh BASE_URL}"; base="${base%/}"
fails=0
ok() { echo "ok   $1"; }
bad() { echo "FAIL $1"; fails=$((fails + 1)); }
json() { python3 -c "import json,sys; d=json.load(sys.stdin); sys.exit(0 if ($1) else 1)"; }
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT

# get NAME PATH [curl args...]: body -> $tmp/NAME, headers -> $tmp/NAME.h, prints the status code
get() {
  local name="$1" path="$2"; shift 2
  curl -sS --max-time 20 -o "$tmp/$name" -D "$tmp/$name.h" -w '%{http_code}' "$@" "$base$path" || true
}

s=$(get readyz /readyz)
if [ "$s" = 200 ] && json 'd["ready"]' <"$tmp/readyz"; then
  ok "/readyz ready, release $(python3 -c 'import json,sys; print(json.load(sys.stdin)["release_id"])' <"$tmp/readyz")"
  if [ -n "${EXPECT_RELEASE:-}" ]; then
    json "d['release_id'] == ${EXPECT_RELEASE}" <"$tmp/readyz" && ok "release is $EXPECT_RELEASE" || bad "release is not $EXPECT_RELEASE"
  fi
else bad "/readyz -> $s"; fi

s=$(get search '/api/v1/search_courses?query=02105')
[ "$s" = 200 ] && grep -q '02105' "$tmp/search" && ok "search_courses finds 02105" || bad "search_courses -> $s"

s=$(get mcp /mcp/public -X POST -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}')
if [ "$s" = 200 ] && json 'len(d["result"]["tools"]) > 0' <"$tmp/mcp"; then
  ok "/mcp/public tools/list: $(python3 -c 'import json,sys; print(len(json.load(sys.stdin)["result"]["tools"]))' <"$tmp/mcp") tools"
else bad "/mcp/public tools/list -> $s"; fi

s=$(get mcpauth /mcp -X POST -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}')
[ "$s" = 401 ] && grep -qi '^www-authenticate:.*resource_metadata' "$tmp/mcpauth.h" \
  && ok "/mcp without a token: 401 with resource_metadata" || bad "/mcp without a token -> $s"

s=$(get prm /.well-known/oauth-protected-resource)
[ "$s" = 200 ] && json '"resource" in d' <"$tmp/prm" && ok "/.well-known/oauth-protected-resource" || bad "/.well-known/oauth-protected-resource -> $s"

for path in / /course/02105 /da/course/02105; do
  s=$(get page "$path")
  if [ "$s" = 200 ] && grep -qi '^content-security-policy:.*script-src' "$tmp/page.h"; then
    ok "$path 200 with CSP$(grep -i '^cf-cache-status:' "$tmp/page.h" | tr -d '\r' | sed 's/^/, /')"
  else bad "$path -> $s (or no CSP)"; fi
done

s=$(get plan /plan)
grep -qi '^cf-cache-status: *hit' "$tmp/plan.h" && bad "/plan is served from the CDN cache" || ok "/plan not a cache HIT ($s)"

echo; [ "$fails" = 0 ] && echo "smoke: all passed" || { echo "smoke: $fails failed"; exit 1; }
