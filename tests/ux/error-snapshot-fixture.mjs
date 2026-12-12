// Synthetic IDs and telemetry dimensions for the isolated dashboard tests.
export function syntheticErrorSnapshot(now = Date.now()) {
  const ago = hours => new Date(now - hours * 3_600_000).toISOString();
  const repeats = Array.from({ length: 1000 }, () => ({
    fingerprint: 'a'.repeat(64), app: 'the-room', severity: 'error', firstSeenAt: ago(2),
  }));
  return {
    version: 1,
    kind: 'synthetic',
    linear: {
      state: 'verified', capturedAt: ago(1), scope: 'workslip-workspace',
      issues: [
        { id: 'SYNTHETIC-1', state: 'open', confirmed: true },
        { id: 'SYNTHETIC-1', state: 'open', confirmed: true },
        { id: 'SYNTHETIC-2', state: 'closed', confirmed: true },
        { id: 'SYNTHETIC-3', state: 'duplicate', confirmed: true },
        { id: 'SYNTHETIC-4', state: 'open', confirmed: false },
      ],
    },
    azure: {
      state: 'verified', policy: 'platformy-37+boney-313', capturedAt: ago(1), coveredFrom: ago(169),
      apps: ['the-room', 'workslip'],
      signals: [...repeats, { fingerprint: 'b'.repeat(64), app: 'workslip', severity: 'warning', firstSeenAt: ago(72) }],
    },
  };
}
