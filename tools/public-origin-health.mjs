import { appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// The Azure public origin. /ping.json is the retired Worker probe and is not checked.
export const publicHealthUrl = 'https://mrsoftware.dk/health';
const maxBytes = 16_384;

export async function checkPublicHealth(request = fetch) {
  const response = await request(publicHealthUrl, {
    method: 'GET',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
    headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
  });
  if (response.status !== 200) {
    await response.body?.cancel();
    throw Error(`Public origin health check failed for ${publicHealthUrl} (HTTP ${response.status})`);
  }
  const declared = Number(response.headers.get('content-length'));
  if (Number.isInteger(declared) && declared > maxBytes) {
    await response.body?.cancel();
    throw Error(`Public origin health response is too large (${declared} bytes)`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > maxBytes) throw Error(`Public origin health response is too large (${bytes.length} bytes)`);
  let body;
  try {
    body = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw Error(`Public origin health check returned invalid JSON from ${publicHealthUrl}`);
  }
  if (typeof body?.revision !== 'string' || body.revision.trim() === '') {
    throw Error(`Public origin health check returned no revision from ${publicHealthUrl}`);
  }
  return {
    url: publicHealthUrl,
    status: response.status,
    revision: body.revision,
    ...(typeof body.mode === 'string' && body.mode.trim() !== '' ? { mode: body.mode } : {}),
  };
}

function healthLine(result) {
  const mode = result.mode === undefined ? '' : ` mode ${JSON.stringify(result.mode)}`;
  return `${result.url} HTTP ${result.status} revision ${JSON.stringify(result.revision)}${mode}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkPublicHealth().then(async result => {
    const line = healthLine(result);
    process.stdout.write(line);
    if (process.env.GITHUB_STEP_SUMMARY) {
      await appendFile(process.env.GITHUB_STEP_SUMMARY, `## Public origin health\n\n${line}`);
    }
  }).catch(error => {
    process.stderr.write(`${error instanceof Error && error.message ? error.message : 'Public origin health check failed'}\n`);
    process.exitCode = 1;
  });
}
