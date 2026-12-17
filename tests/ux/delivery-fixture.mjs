// Synthetic counts. The two special rows make coverage explicit even when empty.
function period(size, date) {
  function row(repo, start, end, left, weeks, arrivals, mapped = true) {
    return {
      repo, mapped, weeks, new: arrivals, done: start - left, canceled: 0, removed: 0,
      open: [...Array(size - 1).fill(start), end], left: [...Array(size - 1).fill(start), left],
    };
  }
  return {
    date, teams: [30, 2],
    rows: [
      row('example', 32, 30, 27, [1, 1, 1, 1], 12),
      row('no-match', 0, 0, 0, [0, 0, 0, 0], 0, false),
      row('@shared', 2, 2, 2, [0, 0, 0, 0], 0),
      row('@unmapped', 0, 0, 0, [0, 0, 0, 0], 0, false),
    ],
  };
}

export function sampleDelivery() {
  return {
    version: 1,
    daily: { ...period(15, '2026-01-05'), time: '09:15', stats: { started: 7, urgent: 3, unassigned: 2, overdue: 1, prs: 4 } },
    weekly: { ...period(8, '2026-01-04'), stats: { created: [3, 5], completed: [2, 4], canceled: [1, 0], merged: [8, 6] } },
  };
}
