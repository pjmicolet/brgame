#!/usr/bin/env bash
# Links development tasks on GitHub, and shows the order of a milestone with what is missing from it.
# Usage: plan.sh show <milestone title>
#        plan.sh under <parent> <task>...   the tasks are parts of the parent
#        plan.sh needs <task> <other>...    the task waits until the others are closed
set -euo pipefail

usage() { sed -n '3,5s/^# //p' "$0" >&2; exit 2; }
issues='repos/{owner}/{repo}/issues'
# The links want the internal id of an issue, not its number.
id_of() { gh api "$issues/$1" --jq .id; }

link() {
  local path=$1 field=$2 listed; shift 2
  listed=$(gh api --paginate "$path" --jq '.[].number')
  for number in "$@"; do
    if grep -qx "$number" <<<"$listed"; then echo "#$number: linked already"; continue; fi
    gh api "$path" -F "$field=$(id_of "$number")" --silent
    echo "#$number: linked"
  done
}

show() {
  local data problems=
  # One request for everything: a request for each issue takes seconds.
  data=$(gh api graphql -F owner='{owner}' -F repo='{repo}' -f title="$1" -f query='
    query($owner: String!, $repo: String!, $title: String!) { repository(owner: $owner, name: $repo) { owner { login }
      milestones(query: $title, first: 20) { nodes { title issues(states: OPEN, first: 100, orderBy: {field: CREATED_AT, direction: ASC}) {
        totalCount nodes { number title body author { login } labels(first: 20) { nodes { name } }
          blockedBy(first: 50) { nodes { number state } } subIssuesSummary { total } } } } } } }')
  data=$(jq -c --arg title "$1" '.data.repository | .owner.login as $owner | .milestones.nodes[] | select(.title == $title) | .issues + {owner: $owner}' <<<"$data")
  [ -n "$data" ] || { echo "No milestone \"$1\"." >&2; exit 1; }
  [ "$(jq .totalCount <<<"$data")" -le 100 ] || { echo "More than 100 open issues: this would show only a part." >&2; exit 1; }

  while IFS= read -r issue; do
    field() { jq -r "$1" <<<"$issue"; }
    number=$(field .number)
    labels=" $(field '[.labels.nodes[].name] | join(" ")') "
    has() { [[ $labels == *" $1 "* ]]; }
    # Anyone can open an issue here, so text by others never becomes work.
    [ "$(field '.author.login // ""')" = "$(jq -r .owner <<<"$data")" ] || { problems+="#$number is by someone else"$'\n'; continue; }

    waits=$(field '[.blockedBy.nodes[] | select(.state == "OPEN") | "#\(.number)"] | join(" ")')
    body=$(field .body | tr -d '\r')
    size=$(sed -nE 's/^\*\*Size:\*\* *([SML])([^A-Za-z].*)?$/\1/p' <<<"$body" | head -1)
    kind=issue; if has task; then kind=task; elif has needs-user; then kind=user; fi
    marks=; for label in ready in-progress needs-design idea; do if has $label; then marks+=" $label"; fi; done
    printf '%-5s #%-4s %s %s%s%s\n' "$kind" "$number" "${size:--}" "$(field .title)" "${waits:+  (waits for $waits)}" "${marks:+  [${marks# }]}"

    if has task; then
      for part in Task Approach Event "Reach it" "Done when" Files "Tests to run" "Leave out" Size "Together with"; do
        grep -qF "**$part:**" <<<"$body" || problems+="#$number lacks **$part:**"$'\n'
      done
      [ -n "$size" ] || problems+="#$number: the size is not S, M or L"$'\n'
    else
      if has ready; then problems+="#$number is ready, but not a task"$'\n'; fi
      # Parked ones are left out of the plan on purpose.
      has needs-user || has needs-design || has idea || [ "$(field .subIssuesSummary.total)" -gt 0 ] || problems+="#$number has no tasks yet"$'\n'
    fi
    if has ready && { has needs-user || has needs-design || has idea; }; then problems+="#$number is ready, but still has an open question"$'\n'; fi
  done < <(jq -c '.nodes[]' <<<"$data")

  echo
  if [ -n "$problems" ]; then printf 'Missing:\n%s' "$problems"; else echo "Nothing is missing."; fi
}

case "${1:-}" in
  show) [ $# -eq 2 ] || usage; show "$2" ;;
  under) [ $# -ge 3 ] || usage; parent=$2; shift 2; link "$issues/$parent/sub_issues" sub_issue_id "$@" ;;
  needs) [ $# -ge 3 ] || usage; task=$2; shift 2; link "$issues/$task/dependencies/blocked_by" issue_id "$@" ;;
  *) usage ;;
esac
