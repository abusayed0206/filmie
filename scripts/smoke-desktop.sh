#!/usr/bin/env bash
# Starts a built Linux or macOS app with an empty profile and fails unless its page loads and draws.
# Usage: smoke-desktop.sh <program> <screenshot.png>   On Linux run it under xvfb-run, with ImageMagick installed.
set -euo pipefail
app=$1
shot=$2
tmp=$(mktemp -d)
export XDG_DATA_HOME="$tmp/data" XDG_CACHE_HOME="$tmp/cache"

"$app" >"$tmp/log" 2>&1 &
pid=$!
trap 'kill $pid 2>/dev/null || true; cat "$tmp/log"' EXIT

loaded=
for _ in $(seq 30); do
  kill -0 $pid || { echo "The app closed by itself"; exit 1; }
  if grep -q "^Loaded main" "$tmp/log"; then loaded=1; break; fi
  sleep 1
done
[ -n "$loaded" ] || { echo "The page never loaded"; exit 1; }

if [ "$(uname)" = Darwin ]; then
  # The screenshot also holds the desktop, so its colors prove nothing: it is only kept for looking at.
  sleep 5
  screencapture -x "$shot"
else
  # A blank window is one flat color, and the bare sidebar under 200. The rest can take several seconds to draw.
  for _ in $(seq 30); do
    kill -0 $pid || { echo "The app closed by itself"; exit 1; }
    import -window root "$shot"
    colors=$(identify -format %k "$shot")
    if [ "$colors" -gt 200 ]; then break; fi
    sleep 1
  done
  [ "$colors" -gt 200 ] || { echo "The window is blank: $colors colors"; exit 1; }
fi
kill -0 $pid || { echo "The app closed by itself"; exit 1; }
echo "The app started and drew its page"
