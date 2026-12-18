#!/usr/bin/env bash
# One-time GitHub setup for a new repository. Requires the GitHub CLI (gh), logged in as admin.
# Usage: bash scripts/setup-github.sh <owner>/<repo>
set -euo pipefail

REPO="${1:?Usage: bash scripts/setup-github.sh <owner>/<repo>}"
CHECK_NAME="${CHECK_NAME:-validate}"

command -v gh >/dev/null || { echo "GitHub CLI (gh) is required: https://cli.github.com"; exit 1; }

echo "1/4 Creating dev and staging from main"
SHA="$(gh api "repos/$REPO/git/ref/heads/main" --jq .object.sha)"
for b in dev staging; do
  gh api "repos/$REPO/git/refs" -f ref="refs/heads/$b" -f sha="$SHA" >/dev/null 2>&1 \
    && echo "  created $b" || echo "  $b already exists"
done

echo "2/4 Default branch dev, merge commits only, delete merged branches"
gh repo edit "$REPO" \
  --default-branch dev \
  --enable-merge-commit \
  --enable-squash-merge=false \
  --enable-rebase-merge=false \
  --delete-branch-on-merge

echo "3/4 Protecting dev, staging and main (pull request + passing CI '$CHECK_NAME')"
for b in dev staging main; do
  if gh api -X PUT "repos/$REPO/branches/$b/protection" --input - >/dev/null 2>&1 <<JSON
{
  "required_status_checks": { "strict": true, "contexts": ["$CHECK_NAME"] },
  "enforce_admins": true,
  "required_pull_request_reviews": { "required_approving_review_count": 0 },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON
  then
    echo "  protected $b"
  else
    echo "  WARNING: could not protect $b (private repositories need a paid GitHub plan)."
  fi
done

echo "4/4 Visibility check"
gh repo view "$REPO" --json visibility --jq '"  visibility: " + .visibility'
echo "Done. Branch names for api and web repositories must match."
