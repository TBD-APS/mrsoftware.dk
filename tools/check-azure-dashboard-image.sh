#!/usr/bin/env bash
# Checks a built dashboard image the way Azure meets it, with synthetic settings and no network beyond this machine.
set -Eeuo pipefail
image=${1:?Pass the image} revision=${2:?Pass the source revision}
name="mrsoftware-dashboard-check-$$" port=${PORT:-18080} work=$(mktemp -d)
trap 'docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf -- "$work"' EXIT

test "$(docker image inspect -f '{{.Config.User}}' "$image")" = node
# The repository and its build artifacts are public, so no snapshot may be in the image.
docker run --rm --network none --entrypoint sh "$image" -ec '
  test ! -w /app
  test -z "$(find /app -path /app/node_modules -prune -o \( -name "data.js*" -o -name "graphs.js*" -o -name "errors.json" -o -name "delivery.json" -o -name "snapshot.json" -o -name "private-dashboard.json" \) -print)"'
# Without its container address and identity the app stops instead of running with nothing to show.
if docker run --rm --network none "$image" > "$work/unset.txt" 2>&1; then echo 'The app started without settings.'; exit 1; fi
grep -q 'snapshot container' "$work/unset.txt"

docker run --detach --name "$name" -p "127.0.0.1:$port:8080" \
  -e DASHBOARD_AUTHY_CLIENT_ID=22222222-2222-4222-8222-222222222222 \
  -e MR_DASHBOARD_IDENTITY_CLIENT_ID=11111111-1111-4111-8111-111111111111 \
  -e MR_DASHBOARD_SNAPSHOT_CONTAINER=https://synthetic.blob.core.windows.net/website-dashboard-snapshot \
  -e IDENTITY_ENDPOINT=http://127.0.0.1:1/msi/token -e IDENTITY_HEADER=synthetic "$image" >/dev/null
base="http://127.0.0.1:$port"
if ! curl --retry 10 --retry-all-errors --retry-delay 1 --max-time 5 -fsS "$base/health" > "$work/health.json"; then docker logs "$name"; exit 1; fi
jq -e --arg sha "$revision" '. == {status: "ok", mode: "azure-dashboard", revision: $sha}' "$work/health.json" >/dev/null

status() { curl -sS --max-time 5 -o /dev/null -w '%{http_code}' "$@"; }
site=(-H 'Host: dashboard.mrsoftware.dk')
for path in / /_development/ /_development/data.js /auth/sign-in; do test "$(status "$base$path")" = 404; done
for path in /_development/data.js /css/site.css; do test "$(status "${site[@]}" "$base$path")" = 401; done
curl -sS --max-time 5 "${site[@]}" -H 'Accept: text/html' -D "$work/headers.txt" -o /dev/null "$base/?development=tradey"
tr -d '\r' < "$work/headers.txt" > "$work/lines.txt"
head -1 "$work/lines.txt" | grep -q ' 303 '
grep -qix 'location: /auth/sign-in?return=%2F%3Fdevelopment%3Dtradey' "$work/lines.txt"
grep -qix 'cache-control: private, no-store' "$work/lines.txt"
grep -qix 'x-robots-tag: noindex, nofollow, noarchive' "$work/lines.txt"
curl -sS --max-time 5 "${site[@]}" -D "$work/headers.txt" -o /dev/null "$base/auth/sign-in"
grep -qi '^location: https://authy.mrsoftware.dk/authorize?.*client_id=22222222-2222-4222-8222-222222222222.*redirect_uri=https%3A%2F%2Fdashboard.mrsoftware.dk%2Fauth%2Fcallback' "$work/headers.txt"
echo 'The dashboard image is ready.'
