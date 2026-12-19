#!/usr/bin/env bash
# Renders the last frame of every scene of every saved lesson in headless Chrome and prints board metrics
# (overflow, clipping, shrinking, small text, overlaps, component mix). Free: no AI calls, saved lessons only.
# Needs the dev servers running. Usage: scripts/audit-boards.sh [query], e.g. "flow=0&fit=0" for the old board.
set -euo pipefail
URL="${AUDIT_URL:-http://127.0.0.1:3000}/audit?${1:-}"
PROFILE="$(mktemp -d)"
trap 'rm -rf "$PROFILE"' EXIT
CHROME="$(command -v google-chrome || command -v chromium)"
"$CHROME" --headless=new --disable-gpu --no-first-run --user-data-dir="$PROFILE" --window-size=1700,1100 \
  --virtual-time-budget="${AUDIT_BUDGET_MS:-600000}" --dump-dom "$URL" 2>/dev/null \
  | python3 -c 'import sys,re,html; m=re.search(r"<pre id=\"audit-result\"[^>]*>(.*?)</pre>", sys.stdin.read(), re.S); print(html.unescape(m.group(1)) if m else "audit did not finish (raise AUDIT_BUDGET_MS?)")'
