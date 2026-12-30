#!/usr/bin/env bash
# Waits until the merger has dealt with a pull request, and prints what happened. Run it in the background after marking it ready.
# Usage: wait.sh <number> [minutes]
# It stops after 55 minutes by default: later than an hour, a session's context costs its full price again and a fresh one is cheaper.
set -euo pipefail

number=${1:?Usage: wait.sh <number> [minutes]}
end=$((SECONDS + ${2:-55} * 60))

while :; do
  # A failed request, such as a lost connection, only means trying again.
  state=$(gh pr view "$number" --json state,isDraft --jq 'if .state == "OPEN" and .isDraft then "SENT BACK" else .state end' 2>/dev/null || true)
  case "$state" in
    MERGED|CLOSED) echo "#$number: $state"; exit 0 ;;
    "SENT BACK")
      echo "#$number was sent back:"
      gh pr view "$number" --json comments --jq '[.comments[] | select(.body | startswith("**Sent back**"))] | last | .body // "No comment says why: read the pull request."' 2>/dev/null
      exit 0 ;;
  esac
  [ "$SECONDS" -lt "$end" ] || { echo "#$number: not dealt with yet. Stop waiting. If it is sent back later, a new session takes it with /pickup $number."; exit 0; }
  sleep 60
done
