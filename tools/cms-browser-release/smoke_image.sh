#!/usr/bin/env bash
set -Eeuo pipefail

image=${1:?Usage: smoke_image.sh IMAGE}

# The mount must be writable: --read-only would hide incorrect image permissions.
docker run --rm --network none --entrypoint sh "$image" -ec '
  test "$(id -u)" -ne 0
  test -r /srv/cms-browser/index.html
  test -r /srv/cms-browser/assets.json
  writable=$(find /srv/cms-browser /app -writable -print -quit)
  if [ -n "$writable" ]; then
    printf "CMS image path is writable by the runtime user: %s\n" "$writable" >&2
    exit 1
  fi
'

# Boot the real entrypoint. Probe its loopback without ports, credentials or Azure.
container=$(docker run --detach --network none --read-only "$image")
cleanup() {
  result=$?
  if (( result != 0 )); then docker logs "$container" >&2 || true; fi
  docker rm --force "$container" >/dev/null || true
}
trap cleanup EXIT

docker exec -i "$container" node --input-type=module - <<'NODE'
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const local = 'http://127.0.0.1:8080';
const request = (path, options) => fetch(local + path, {
  redirect: 'manual', signal: AbortSignal.timeout(1_000), ...options,
});

let health;
const deadline = Date.now() + 10_000;
while (!health) {
  try {
    health = await request('/health');
  } catch (error) {
    if (error.cause?.code !== 'ECONNREFUSED' || Date.now() >= deadline) throw error;
    await delay(150);
  }
}
assert.equal(health.status, 200, 'CMS browser health must return HTTP 200');
assert.deepEqual(await health.json(), { status: 'ok', component: 'platform-cms-browser' });

const guest = await request('/backoffice/cms/platform/', {
  headers: { Host: 'cms.mrsoftware.dk' },
});
assert.equal(guest.status, 404, 'the packaged editor must fail closed without Azure configuration');
assert.equal(guest.headers.get('cache-control'), 'private, no-store');
await guest.arrayBuffer();
NODE
