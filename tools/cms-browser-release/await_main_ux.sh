#!/usr/bin/env bash
# Admit only a green UX run from this repository for the exact current main commit.
set -Eeuo pipefail

revision=${1:-}
[[ "$revision" =~ ^[0-9a-f]{40}$ && "${GITHUB_REPOSITORY:-}" == TBD-APS/mrsoftware.dk ]]

# The separate UX workflow can finish after the browser image build. Fail closed on
# failure or timeout rather than treating a green Docker smoke as full main validation.
ux_workflow=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/ux-gate.yml" --jq .id)
[[ "$ux_workflow" =~ ^[1-9][0-9]{0,18}$ ]]
passed=false
for ((attempt=1; attempt<=36; attempt++)); do
  [[ "$(gh api "repos/$GITHUB_REPOSITORY/git/ref/heads/main" --jq .object.sha)" == "$revision" ]]
  status=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/ux-gate.yml/runs?branch=main&event=push&head_sha=$revision&per_page=10" |
    jq -er --arg sha "$revision" --arg id "$ux_workflow" '
      [.workflow_runs[] | select(.head_sha == $sha and .head_branch == "main" and
        .event == "push" and (.workflow_id|tostring) == $id and
        .repository.id == 1367464772 and .head_repository.id == 1367464772)]
      | sort_by(.id) | last
      | if . == null or .status != "completed" then "pending" else .conclusion end')
  case "$status" in
    success) passed=true; break ;;
    pending) if ((attempt < 36)); then sleep 15; fi ;;
    *) printf 'Exact-main UX gate did not pass: %s\n' "$status" >&2; exit 1 ;;
  esac
done
[[ "$passed" == true ]] || { echo 'Timed out waiting for the exact-main UX gate.' >&2; exit 1; }
