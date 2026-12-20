#!/usr/bin/env bash
set -Eeuo pipefail

image=${1:?Usage: smoke_room_image.sh IMAGE}

docker run --rm --network none --entrypoint sh "$image" -ec '
  test "$(id -u)" -ne 0
  grep -q "data-room-cms-bundle=\"text-v1\"" /srv/cms-browser/index.html
  if grep -q "Redigér webstedet\|Udgiv forsiden\|/backoffice/cms/platform/" /srv/cms-browser/index.html /srv/cms-browser/_astro/room-editor.js; then
    echo "Room image contains the MR Software editor" >&2
    exit 1
  fi
  test -r /srv/cms-browser/assets.json
  writable=$(find /srv/cms-browser /app -writable -print -quit)
  if [ -n "$writable" ]; then
    printf "CMS image path is writable by the runtime user: %s\n" "$writable" >&2
    exit 1
  fi
'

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
assert.equal(health.status, 200, 'Room browser health must return HTTP 200');
assert.deepEqual(await health.json(), { status: 'ok', component: 'platform-cms-browser' });

const guest = await request('/cms/', { headers: { Host: 'cms.theroom.mrsoftware.dk' } });
assert.equal(guest.status, 404, 'the Room editor must fail closed without Azure configuration');
assert.equal(guest.headers.get('cache-control'), 'private, no-store');
await guest.arrayBuffer();
NODE
