export const secondSessionBinding = 'SALES_VOICE_SECOND_SESSION_ENABLED';

// Use the pinned Boney ledger's controlled window, including provider token expiry.
export const secondSessionSql = `
  WITH windows AS (
    SELECT r.state, r.conversation_id, r.actual_microusd, c.window_end,
           r.agent_id = ? AND r.version_id = ? AS same_pin,
           c.window_end IS NOT NULL AND c.window_end > 0 AND c.window_end <= ? AS ended
    FROM voice_budget_reservations r
    LEFT JOIN voice_budget_controlled c ON c.reservation_id = r.id
  )
  SELECT COUNT(*) FILTER (WHERE same_pin) AS prior_sessions,
         COUNT(*) FILTER (WHERE same_pin AND ended AND conversation_id IS NOT NULL
                           AND state IN ('reserved', 'settled')) AS ended_sessions,
         COUNT(*) FILTER (WHERE state NOT IN ('reserved', 'settled') OR conversation_id IS NULL
                           OR ((state = 'reserved' OR window_end IS NOT NULL) AND NOT ended)
                           OR (state = 'settled' AND actual_microusd IS NULL)) +
         (SELECT COUNT(*) FROM voice_budget_llm_calls WHERE finished_at IS NULL) +
         (SELECT COUNT(*) FROM voice_budget_dictations WHERE finished_at IS NULL) AS uncertain
  FROM windows`;

export function secondSessionEligible(evidence) {
  return evidence?.prior_sessions === 1 && evidence.ended_sessions === 1 && evidence.uncertain === 0;
}
