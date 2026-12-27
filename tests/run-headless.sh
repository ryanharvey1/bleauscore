#!/usr/bin/env bash
# Opens the test page in headless Chrome and exits 1 unless every test passed.
# Usage: run-headless.sh <chrome> <url of the tests page>
chrome=$1 url=$2
page=$(timeout 60 "$chrome" --headless --disable-gpu --virtual-time-budget=20000 --dump-dom "$url" 2>/dev/null)

summary=$(grep -oE '<p id="summary"[^>]*>[^<]*' <<<"$page" | sed 's/.*>//')
echo "${summary:-The test page did not load}"
grep -oE '<li class="fail">.*' <<<"$page" | sed -E 's/<\/li>/\n/g' | grep 'class="fail"' |
  sed -E 's/<span class="err">/ -- /; s/<[^>]*>//g; s/^FAIL/  FAIL: /'

[[ $summary =~ ^All\ [1-9][0-9]*\ tests\ passed$ ]]
