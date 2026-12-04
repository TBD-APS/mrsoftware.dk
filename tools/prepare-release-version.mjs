import { execFileSync } from 'node:child_process';
import { appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { next, parseVersion } from './release-version/boney/scripts/release-version/release-version.js';

export function prepareReleaseVersion(sha, repoDir = '.') {
  const git = (...args) => execFileSync('git', ['-C', repoDir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  if (!/^[a-f0-9]{40}$/.test(sha ?? '') || git('rev-parse', 'HEAD') !== sha) throw Error('The checkout must match the full release SHA');
  const result = next({ repoDir, initial: '1.0.0' });
  const version = result.version ?? result.previous;
  if (!parseVersion(version ?? '')) throw Error('The release version must be x.y.z');
  let tagged = null;
  try { tagged = git('rev-parse', '--verify', '--quiet', `refs/tags/v${version}^{commit}`); }
  catch (error) { if (error.status !== 1) throw error; }
  if (tagged !== null && tagged !== sha) throw Error(`Tag v${version} belongs to another commit; nothing was deployed`);
  if (result.version === null && tagged !== sha) throw Error('A redeploy must use the exact tagged commit');
  return { version, publish: result.version !== null };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = prepareReleaseVersion(process.env.GITHUB_SHA);
    if (!process.env.GITHUB_OUTPUT) throw Error('GITHUB_OUTPUT is required');
    await appendFile(process.env.GITHUB_OUTPUT, `version=${result.version}\npublish=${result.publish}\n`);
    console.log(`Release v${result.version}${result.publish ? ' (publish after live verification)' : ' (redeploy)'}`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
