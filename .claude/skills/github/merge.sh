#!/usr/bin/env bash
# Merges one of our own pull requests into main if it meets the bar, and says what is missing if not.
# It starts the full run of the tests, which nothing else does: see .github/workflows/checks.yml.
# Usage: merge.sh <number> [--dry-run] [--user-agreed]
#   --dry-run      check everything, don't merge
#   --user-agreed  the user asked for this change to the files under "needs the user" below
set -euo pipefail

number=; dry_run=; agreed=
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry_run=1 ;;
    --user-agreed) agreed=1 ;;
    *[!0-9]*|"") echo "Unknown argument: $arg" >&2; exit 2 ;;
    *) number=$arg ;;
  esac
done
[ -n "$number" ] || { echo "Usage: merge.sh <number> [--dry-run] [--user-agreed]" >&2; exit 2; }

missing=
need() { missing="$missing
- $1"; }
stop_if_missing() { [ -z "$missing" ] || { echo "#$number can't be merged yet:$missing"; exit 1; }; }

pr=$(gh pr view "$number" --json state,isDraft,author,isCrossRepository,baseRefName,headRefOid,body)
field() { jq -r "$1" <<<"$pr"; }
owner=$(gh repo view --json owner --jq .owner.login)
head=$(field .headRefOid)

git fetch --quiet origin main "refs/pull/$number/head"
# Everything the pull request changes, compared with where it left main.
changed=$(git diff --name-only --no-renames "origin/main...$head")
# The same split as in .github/workflows/checks.yml.
code=$(grep -vE '\.md$|^doc/|^\.claude/|^\.github/ISSUE_TEMPLATE/' <<<"$changed" || true)

if [ "$(field .author.login)" != "$owner" ] || [ "$(field .isCrossRepository)" = true ]; then
  echo "#$number is by someone else: the user decides."; exit 1
fi
[ "$(field .state)" = OPEN ] || { echo "#$number is $(field .state)."; exit 1; }
[ "$(field .baseRefName)" = main ] || need "It doesn't go into main."
[ "$(field .isDraft)" = false ] || need "It is a draft: gh pr ready $number"

# A heading of the template counts only with something after it.
body=$(field .body | tr -d '\r' | perl -0pe 's/<!--.*?-->//gs')
has_section() { perl -0ne 'BEGIN { $n = shift } exit(/\*\*\Q$n\E:?\*\*:?\s*(?!\*\*)[^\s*]/ ? 0 : 1)' "$1" <<<"$body"; }
has_section "Checked" || need "The description lacks **Checked:**"
has_section "Not checked" || need "The description lacks **Not checked:** (write \"nothing\" if so)"
if grep -q '^src/' <<<"$changed"; then
  has_section "Older recordings or unfinished runs stop working" ||
    need "The description lacks **Older recordings or unfinished runs stop working:**"
fi

needs_user=$(grep -E '^(\.github/workflows/|\.claude/skills/github/|doc/init\.md$|LICEN[CS]E)' <<<"$changed" || true)
if [ -n "$needs_user" ] && [ -z "$agreed" ]; then
  need "It needs the user, as it changes: $(tr '\n' ' ' <<<"$needs_user")"
fi

# Checks that passed against an older main say little about the code after merging. Documents are exempt.
check_up_to_date() {
  [ -z "$code" ] || git merge-base --is-ancestor origin/main "$head" ||
    need "It is behind main: gh pr update-branch $number, then run this again."
}
check_up_to_date
stop_if_missing

checks_state() {
  gh api "repos/{owner}/{repo}/commits/$head/check-runs?check_name=checks" \
    --jq '.check_runs | sort_by(.started_at) | last | if . == null then "none" else (.conclusion // .status) end'
}
if [ "$(checks_state)" = none ]; then
  echo "Starting all tests on ${head:0:7}"
  # Setting the label is what starts them. Taken off at once, it can be set again for a later commit.
  gh api "repos/{owner}/{repo}/issues/$number/labels" -f 'labels[]=full-tests' --silent
  gh api -X DELETE "repos/{owner}/{repo}/issues/$number/labels/full-tests" --silent
fi
state=
echo "Waiting for the checks on ${head:0:7}"
for _ in $(seq 60); do
  state=$(checks_state)
  case "$state" in none|queued|in_progress|waiting|pending) sleep 15 ;; *) break ;; esac
done
[ "$state" = success ] || need "The checks on ${head:0:7} did not pass: $state (gh pr checks $number)"
stop_if_missing

git fetch --quiet origin main
check_up_to_date
stop_if_missing

if [ -n "$dry_run" ]; then echo "#$number meets the bar. Not merged (dry run)."; exit 0; fi
gh pr merge "$number" --merge --match-head-commit "$head"
echo "#$number is merged."
