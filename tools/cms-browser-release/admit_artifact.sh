#!/usr/bin/env bash
# The owner-only workflow checks the run provenance before calling this script.
set -Eeuo pipefail

source_revision="${1:?Pass the reviewed CI revision.}"
# The MR Software editor by default; The Room's publish workflow names its own image.
image_name="${2:-platform-cms-browser}"
[[ "$image_name" == platform-cms-browser || "$image_name" == the-room-cms-browser ]] || {
  echo 'Unknown CMS browser image.' >&2
  exit 1
}
: "${BUILD_RUN:?Pass the reviewed CI run ID.}"
: "${GITHUB_REPOSITORY:?Missing repository.}"
: "${GITHUB_OUTPUT:?Missing workflow output file.}"
[[ "$source_revision" =~ ^[0-9a-f]{40}$ && "$BUILD_RUN" =~ ^[1-9][0-9]{0,18}$ ]] || {
  echo 'Invalid reviewed CMS browser revision or run ID.' >&2
  exit 1
}

if ! list=$(gh api --paginate --slurp "repos/$GITHUB_REPOSITORY/actions/runs/$BUILD_RUN/artifacts?per_page=100"); then
  echo 'Unable to list all artifacts for the reviewed CMS browser build.' >&2
  exit 1
fi
if ! artifact=$(jq -cer --arg sha "$source_revision" --arg image "$image_name" '
  [.[] | .artifacts[] | select(.name == ($image + "-" + $sha))] | select(length == 1) | .[0]
' <<<"$list"); then
  echo 'Expected exactly one artifact for the reviewed CMS browser build.' >&2
  exit 1
fi
if ! jq -e --arg run "$BUILD_RUN" --arg sha "$source_revision" '
  select(.expired == false and .size_in_bytes > 0 and .size_in_bytes <= 263192576 and
    (.workflow_run.id|tostring) == $run and .workflow_run.head_sha == $sha and
    .workflow_run.repository_id == 1367464772 and .workflow_run.head_repository_id == 1367464772 and
    .workflow_run.head_branch == "main" and (.digest | test("^sha256:[0-9a-f]{64}$")) and
    (.id | tostring | test("^[1-9][0-9]{0,18}$")))
' <<<"$artifact" >/dev/null; then
  echo 'The CMS artifact metadata does not match the reviewed build.' >&2
  exit 1
fi
printf 'source=%s\nartifact_id=%s\ndigest=%s\n' "$source_revision" \
  "$(jq -r '.id' <<<"$artifact")" "$(jq -r '.digest' <<<"$artifact")" >> "$GITHUB_OUTPUT"
