#!/usr/bin/env bash
# Read-only overview of the repository and GitHub. It fetches, and changes nothing else.
set -euo pipefail

base=origin/main
owner=$(gh repo view --json owner --jq .owner.login)
main_folder=$(git worktree list --porcelain | sed -n '1s/^worktree //p')

git fetch --quiet --prune origin

echo "## Main folder"
echo "$(git -C "$main_folder" branch --show-current): $(git -C "$main_folder" rev-list --count "HEAD..$base") behind $base," \
  "$(git -C "$main_folder" rev-list --count "$base..HEAD") not in it, $(git -C "$main_folder" status --short | wc -l | tr -d ' ') changed or untracked"

echo; echo "## Open pull requests"
gh pr list --limit 50 --json number,title,author,isDraft,mergeable,reviewDecision,statusCheckRollup --jq '.[] |
  "#\(.number) \(.title) | \(.author.login)\(if .isDraft then " | draft" else "" end) | \(.mergeable) | \(.reviewDecision // "" | if . == "" then "no review" else . end) | failed checks: \([.statusCheckRollup[]? | select(.conclusion == "FAILURE")] | length)"'

issues=$(gh issue list --limit 500 --json number,title,author,labels,updatedAt)
list_issues() { jq -r --arg owner "$owner" "[.[] | . + {names: [.labels[].name]}] | .[] | select($1) | \"#\(.number) \(.title) | \(.author.login) | \(.updatedAt[:10])\"" <<<"$issues"; }

echo; echo "## Issues by others, to triage"
list_issues '.author.login != $owner'
echo; echo "## Friction reported"
list_issues '.author.login == $owner and (.names | index("workflow"))'
echo; echo "## Issues without a label for who does it"
list_issues '(.names - (.names - ["sim", "ui", "tuner", "idea", "needs-user", "code", "workflow"])) == []'
echo; echo "## In progress, untouched for 3 days"
list_issues '(.names | index("in-progress")) and (.updatedAt | fromdate) < (now - 3 * 86400)'

echo; echo "## Worktrees"
path=; branch=; lock=
# Folders in which a program runs, such as a session that has not locked its worktree.
busy=$(lsof -a -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | sort -u || true)
report_worktree() {
  [ -n "$path" ] && [ "$path" != "$main_folder" ] || return 0
  local unmerged changed ignored pid
  [ -d "$path" ] || { echo "${path##*/}: folder is gone"; return 0; }
  unmerged=$(git -C "$path" rev-list --count "$base..HEAD")
  changed=$(git -C "$path" status --short | grep -v '^?? node_modules$' | tr '\n' ';' || true)
  ignored=$(git -C "$path" status --short --ignored | sed -n 's/^!! //p' | grep -vE '^(node_modules|dist|coverage)/?$|\.DS_Store$' | tr '\n' ' ' || true)
  if [ -n "$lock" ]; then
    pid=$(sed -n 's/.*pid \([0-9]*\).*/\1/p' <<<"$lock")
    if [ -n "$pid" ] && ! ps -p "$pid" >/dev/null 2>&1; then lock="locked by a session that ended"; else lock="IN USE"; fi
  fi
  if [ "$lock" != "IN USE" ] && awk -v p="$path" '$0 == p || index($0, p "/") == 1 { found = 1 } END { exit !found }' <<<"$busy"; then lock="IN USE"; fi
  echo "${path##*/} [$branch]: $unmerged unmerged${lock:+ | $lock}${changed:+ | changed: $changed}${ignored:+ | ignored files: $ignored}"
}
while IFS= read -r line; do
  case "$line" in
    "worktree "*) path=${line#worktree } ;;
    "branch "*) branch=${line#branch refs/heads/} ;;
    detached) branch=detached ;;
    locked*) lock="locked ${line#locked}" ;;
    "") report_worktree; path=; branch=; lock= ;;
  esac
done < <(git worktree list --porcelain; echo)

echo; echo "## Branches with nothing unmerged and no worktree"
git for-each-ref --merged "$base" --format='%(refname:short)|%(worktreepath)' refs/heads | sed -n 's/|$//p' | grep -v '^main$' || true
echo; echo "## Branches on GitHub with nothing unmerged"
git for-each-ref --merged "$base" --format='%(refname:lstrip=3)' refs/remotes/origin | grep -vE '^(main|HEAD)$' || true
