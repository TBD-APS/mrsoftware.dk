#!/usr/bin/env bash
# Admit only a green UX run from this repository for the exact current main commit.
set -Eeuo pipefail

revision=${1:-}
[[ "$revision" =~ ^[0-9a-f]{40}$ && "${GITHUB_REPOSITORY:-}" == TBD-APS/mrsoftware.dk ]]

# The separate UX workflow can finish after the browser image build. Fail closed on
# failure or timeout rather than treating a green Docker smoke as full main validation.
main_endpoint="repos/$GITHUB_REPOSITORY/git/ref/heads/main"
workflow_endpoint="repos/$GITHUB_REPOSITORY/actions/workflows/ux-gate.yml"
ux_workflow=''
passed=false
deadline=$((SECONDS + 2400))
gh_api() { timeout --kill-after=2s 10s gh api "$@"; }
# Allow about 40 minutes for the 35-minute UX job plus queue time.
for ((attempt=1; attempt<=161 && SECONDS<deadline; attempt++)); do
  status=pending
  if ! main_sha=$(gh_api "$main_endpoint" --jq .object.sha); then
    echo 'Could not read main; retrying the UX gate.' >&2
  elif [[ "$main_sha" != "$revision" ]]; then
    echo 'Main advanced; refusing to publish this older revision.' >&2
    exit 1
  elif [[ -z "$ux_workflow" ]] && ! ux_workflow=$(gh_api "$workflow_endpoint" --jq .id); then
    ux_workflow=''
    echo 'Could not read the UX workflow; retrying.' >&2
  elif [[ ! "$ux_workflow" =~ ^[1-9][0-9]{0,18}$ ]]; then
    echo 'Unexpected UX workflow ID; refusing publication.' >&2
    exit 1
  elif ! status=$(gh_api "$workflow_endpoint/runs?branch=main&event=push&head_sha=$revision&per_page=10" |
    jq -er --arg sha "$revision" --arg id "$ux_workflow" '
      [.workflow_runs[] | select(.head_sha == $sha and .head_branch == "main" and
        .event == "push" and (.workflow_id|tostring) == $id and
        .repository.id == 1367464772 and .head_repository.id == 1367464772)]
      | sort_by(.id) | last
      | if . == null or .status != "completed" then "pending" else .conclusion end'); then
    echo 'Could not read the UX run status; retrying.' >&2
    status=pending
  fi
  case "$status" in
    success)
      if ! main_sha=$(gh_api "$main_endpoint" --jq .object.sha); then
        echo 'Could not confirm main after the UX gate; retrying.' >&2
      elif [[ "$main_sha" != "$revision" ]]; then
        echo 'Main advanced; refusing to publish this older revision.' >&2
        exit 1
      else
        passed=true
        break
      fi
      ;;
    pending) ;;
    *) printf 'Exact-main UX gate did not pass: %s\n' "$status" >&2; exit 1 ;;
  esac
  if ((attempt < 161 && SECONDS + 15 < deadline)); then sleep 15; fi
done
[[ "$passed" == true ]] || { echo 'Timed out waiting for the exact-main UX gate.' >&2; exit 1; }
