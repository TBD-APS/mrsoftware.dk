#!/usr/bin/env bash
# The main-only GitHub environment holds a write token scoped to this one
# Artifacts repo. Rotate ARTIFACTS_TOKEN in that environment before it expires.
set -euo pipefail

source_sha=$(git rev-parse HEAD)
if [[ "$source_sha" != "${GITHUB_SHA:?Missing push revision}" ]]; then
  echo "Skipping superseded push. Current main is $source_sha."
  exit 0
fi
[[ "${ARTIFACTS_ACCOUNT_ID:-}" =~ ^[0-9a-f]{32}$ ]] || { echo "Invalid Artifacts account ID" >&2; exit 1; }
remote="https://$ARTIFACTS_ACCOUNT_ID.artifacts.cloudflare.net/git/default/mrsoftware-website-repo.git"
auth="Authorization: Bearer ${ARTIFACTS_TOKEN:?Missing Artifacts token}"
unset ARTIFACTS_TOKEN
artifacts_git() {
  GIT_TERMINAL_PROMPT=0 ARTIFACTS_AUTH="$auth" git -c credential.helper= -c http.followRedirects=false \
    --config-env=http.extraHeader=ARTIFACTS_AUTH "$@"
}

artifacts_git fetch --quiet --no-tags --no-recurse-submodules "$remote" refs/heads/main
parent=$(git rev-parse FETCH_HEAD)
# The initial manual import predates the source revision convention below.
if [[ "$parent" == '0571a520bdbd595e5f7cd2011c994b46a035336c' ]]; then
  previous=aa409321f7e50d4895c5360a8438202e382b442d
else
  subject=$(git log -1 --format=%s "$parent")
  if [[ ! "$subject" =~ ^Sync\ GitHub\ main\ ([0-9a-f]{40})$ ]]; then
    echo "Unrecognized Artifacts commit. Check for direct edits before retrying." >&2
    exit 1
  fi
  previous=${BASH_REMATCH[1]}
fi
parent_tree=$(git rev-parse "$parent^{tree}")
if ! git merge-base --is-ancestor "$previous" "$source_sha" ||
   [[ "$(git rev-parse "$previous^{tree}")" != "$parent_tree" ]]; then
  echo "Unexpected Artifacts history. Review both main branches before retrying." >&2
  exit 1
fi

tree=$(git rev-parse "$source_sha^{tree}")
if [[ "$tree" == "$parent_tree" ]]; then
  echo "Artifacts main already has GitHub tree $tree."
  exit 0
fi

# Use only the GitHub tree. The sole parent is the existing Artifacts tip.
next=$(git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit-tree "$tree" -p "$parent" -m "Sync GitHub main $source_sha")
artifacts_git push --quiet "$remote" "$next:refs/heads/main"
verified=$(artifacts_git ls-remote --exit-code "$remote" refs/heads/main)
[[ "${verified%%[[:space:]]*}" == "$next" ]] || { echo "Artifacts main changed after push" >&2; exit 1; }
echo "Verified GitHub $source_sha, tree $tree, Artifacts main $next."
