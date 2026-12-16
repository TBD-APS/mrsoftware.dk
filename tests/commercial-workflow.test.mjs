import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workflow = await readFile(new URL('../.github/workflows/deploy-commercial.yml', import.meta.url), 'utf8');

for (const job of ['validate', 'release']) {
  const definition = workflow.split(`\n  ${job}:\n`)[1].split(/\n  [\w-]+:\n/, 1)[0];
  const admission = definition.match(/^    if: \$\{\{ (.+) \}\}$/m)?.[1];
  const dispatch = {
    repository: 'TBD-APS/mrsoftware.dk', ref: 'refs/heads/main',
    event_name: 'workflow_dispatch', actor_id: '31623093',
    triggering_actor: 'rasm105k', run_attempt: '1',
  };

  test(`${job} independently admits only a fresh owner dispatch from canonical main`, () => {
    assert.ok(admission, `Missing job admission for ${job}`);
    const clauses = admission.split(' && ');
    // The historical owner checks remain, but the retired Worker release cannot run.
    if (job === 'release') assert.equal(clauses.shift(), 'false');
    const predicates = clauses.map(clause => {
      const match = clause.match(/^github\.([a-z_]+) == '([^']+)'$/);
      assert.ok(match, `Unexpected admission clause: ${clause}`);
      return match.slice(1);
    });
    const admits = context => predicates.every(([key, value]) => context[key] === value);
    assert.equal(admits(dispatch), true);
    for (const [key, value] of Object.entries({
      repository: 'TBD-APS/another-repo', ref: 'refs/heads/topic',
      event_name: 'push', actor_id: '1234', triggering_actor: 'other-user',
      run_attempt: '2',
    })) {
      assert.equal(admits({ ...dispatch, [key]: value }), false, key);
      assert.equal(admits({ ...dispatch, [key]: undefined }), false, key);
    }
    assert.equal(admits({ ...dispatch, ref: 'refs/tags/main' }), false);
  });

  test(`${job} verifies the exact current main revision using the release entrypoint`, () => {
    assert.match(definition, /^        run: node tools\/release-eligibility\.mjs$/m);
    const credentialStep = definition.search(/secrets\.|uses: azure\/login@/);
    if (job === 'release') {
      assert.match(definition, /^    needs: validate$/m);
      assert.match(definition, /^    environment: mrsoftware-commercial-production$/m);
      assert.ok(credentialStep > definition.indexOf('run: node tools/release-eligibility.mjs'));
    } else {
      assert.doesNotMatch(definition, /^    environment:|secrets\.|id-token: write/m);
      assert.match(definition, /steps:\n {6}- name: Reject retired Worker release\n {8}run: \|\n {10}echo "::error::This legacy Worker release is retired\.[^\n]+\n {10}exit 1\n {6}- uses: actions\/checkout/);
    }
  });
}
