#!/usr/bin/env bash
# Share Gradle outputs across Linux checks. Only retry a Central download throttled by HTTP 429.
set -euo pipefail
log="$RUNNER_TEMP/gradle-build.log"
if ! mise run gradle -- --no-daemon "$@" 2>&1 | tee "$log"; then
  grep -Fq "Could not GET 'https://repo.maven.apache.org/maven2/" "$log" || exit 1
  grep -Fq 'Received status code 429' "$log" || exit 1
  echo 'Maven Central rate limited dependency resolution. Retrying once in 30 seconds.'
  sleep 30
  # Keep successful work from the first attempt.
  if [[ $1 == clean ]]; then shift; fi
  mise run gradle -- --no-daemon "$@"
fi
