#!/usr/bin/env bash
set -euo pipefail

# Forward both the app and LiveKit. USB carries WebRTC over ICE TCP.
adb get-state >/dev/null
current=$(adb reverse --list)
for port in 3000 3001 17880 17881; do
  endpoint="tcp:$port"
  target=$(awk -v endpoint="$endpoint" 'NF >= 2 && $(NF-1) == endpoint { print $NF }' <<< "$current")
  if [[ -n "$target" && "$target" != "$endpoint" ]]; then
    echo "The device already maps $endpoint to a different service." >&2
    exit 1
  fi
  if [[ -z "$target" ]]; then
    adb reverse --no-rebind "$endpoint" "$endpoint"
  fi
done
echo "Open http://localhost:3000 on the connected Android device."
