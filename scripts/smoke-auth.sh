#!/usr/bin/env bash
# Read-only post-deploy smoke test of council sign-in (ADR-010, AGT-07, ACC-02). No credentials.
# Env: OIDC_ISSUER, PUBLIC_API_URL (api origin), SITE_URL (default: PUBLIC_API_URL),
#      AUTH_ENABLED=true to also check web sign-in, OIDC_WEB_CLIENT_ID (default dtu-compass-web).
# Needs curl and jq. Exits non-zero if any check fails.
set -euo pipefail
issuer="${OIDC_ISSUER:?set OIDC_ISSUER}"; issuer="${issuer%/}"
api="${PUBLIC_API_URL:?set PUBLIC_API_URL}"; api="${api%/}"
site="${SITE_URL:-$api}"; site="${site%/}"
cid="${OIDC_WEB_CLIENT_ID:-dtu-compass-web}"
fails=0
ok() { echo "ok   $1"; }
bad() { echo "FAIL $1"; fails=$((fails + 1)); }
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT

# get NAME URL [curl args...]: body -> $tmp/NAME, headers -> $tmp/NAME.h, prints the status (000 if unreachable)
get() {
  local name="$1" url="$2"; shift 2
  curl -sS --max-time 20 -o "$tmp/$name" -D "$tmp/$name.h" -w '%{http_code}' "$@" "$url" 2>/dev/null || true
}
hdr() { grep -i "^$2:" "$tmp/$1.h" 2>/dev/null | tr -d '\r' || true; }
mcp() { get "$1" "$api/mcp" -X POST -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' "${@:2}" \
  --data '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"smoke-auth","version":"0"}}}'; }

# (a) the issuer's discovery document
s=$(get disc "$issuer/.well-known/openid-configuration")
if [ "$s" = 200 ] && [ "$(jq -r .issuer "$tmp/disc" 2>/dev/null)" = "$issuer" ]; then
  ok "(a) discovery reachable, issuer matches"
else bad "(a) discovery at $issuer -> $s (or issuer differs)"; fi

# (b) protected-resource metadata names the issuer and the scopes
s=$(get prm "$api/.well-known/oauth-protected-resource")
if [ "$s" = 200 ] && jq -e --arg i "$issuer" '.authorization_servers | index($i)' "$tmp/prm" >/dev/null 2>&1 \
  && jq -e '.scopes_supported | (index("compass.plans.read") != null) and (index("compass.plans.write") != null)' "$tmp/prm" >/dev/null 2>&1; then
  ok "(b) protected-resource metadata lists the issuer and compass.plans.*"
else bad "(b) protected-resource metadata -> $s (issuer or compass.plans.* missing; is OIDC_ISSUER set on the api?)"; fi

# (c) /mcp without a token: 401 whose challenge points at the metadata and asks for the scopes
s=$(mcp mcp0)
w=$(hdr mcp0 www-authenticate)
if [ "$s" = 401 ] && grep -q 'resource_metadata=' <<<"$w" && grep -q 'compass\.plans\.read' <<<"$w" && grep -q 'compass\.plans\.write' <<<"$w"; then
  ok "(c) /mcp without a token: 401 with resource_metadata and scope"
else bad "(c) /mcp without a token -> $s, $w"; fi

# (d) a bogus JWT is a clean 401 invalid_token (never 500/503)
b64() { printf '%s' "$1" | base64 | tr '+/' '-_' | tr -d '=\n'; }
jwt="$(b64 '{"alg":"RS256","typ":"JWT","kid":"smoke"}').$(b64 '{"iss":"x","sub":"smoke"}').c2lnbmF0dXJl"
s=$(mcp mcp1 -H "authorization: Bearer $jwt")
if [ "$s" = 401 ] && grep -q 'invalid_token' <<<"$(hdr mcp1 www-authenticate)"; then
  ok "(d) bogus bearer JWT: 401 invalid_token"
else bad "(d) bogus bearer JWT -> $s (503 means the api cannot reach the issuer)"; fi

# (e) web sign-in, only when AUTH_ENABLED
case "$(printf '%s' "${AUTH_ENABLED:-}" | tr '[:upper:]' '[:lower:]')" in
  1 | true | yes)
    s=$(get login "$site/api/auth/login?return_to=/")
    loc=$(hdr login location | sed 's/^[^:]*: *//')
    auth_ep=$(jq -r .authorization_endpoint "$tmp/disc" 2>/dev/null || true)
    q="&${loc#*\?}&"
    ru=$(jq -rn --arg u "$site/api/auth/callback" '$u|@uri')
    if [ "$s" = 302 ] && [ -n "$auth_ep" ] && [ "${loc%%\?*}" = "$auth_ep" ] \
      && [[ $q == *"&code_challenge_method=S256&"* && $q == *"&state="* && $q == *"&nonce="* ]] \
      && [[ $q == *"&client_id=$cid&"* && $q == *"&redirect_uri=$ru&"* ]]; then
      ok "(e) /api/auth/login redirects to the issuer with PKCE S256, state, nonce"
    else bad "(e) /api/auth/login -> $s, ${loc:-no Location}"; fi
    # signed out: 200 with "user": null (the web header control reads this), not a 401
    s=$(get me "$site/api/auth/me")
    if [ "$s" = 200 ] && jq -e '.user == null' "$tmp/me" >/dev/null 2>&1; then
      ok "(e) /api/auth/me signed out: user null"
    else bad "(e) /api/auth/me signed out -> $s"; fi ;;
  *) echo "skip (e) web sign-in: AUTH_ENABLED is not true" ;;
esac

echo
if [ "$fails" = 0 ]; then echo "smoke-auth: all passed"; else echo "smoke-auth: $fails failed"; exit 1; fi
