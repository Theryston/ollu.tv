#!/usr/bin/env bash
set -euo pipefail

# Keep the app listeners on loopback. Only share the two development ports
# with peers on the directly connected network of the configured address.
host=$(node --env-file=apps/api/.env -p 'process.env.LOCAL_LAN_IP ?? ""')
if [[ ! "$host" =~ ^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)[0-9.]+$ ]]; then
  echo "Set LOCAL_LAN_IP in apps/api/.env to the computer's private IPv4 address." >&2
  exit 1
fi
network=$(ip -4 route show scope link src "$host" | cut -d' ' -f1)
if [[ ! "$network" =~ ^[0-9.]+/[0-9]+$ ]]; then
  echo "Expected one directly connected network for $host." >&2
  exit 1
fi

command -v socat >/dev/null || { echo "Install socat for LAN development." >&2; exit 1; }
if [[ -n "$(ss -H -4ltn '( sport = :3000 or sport = :3001 )')" ]]; then
  echo "Stop existing development listeners on ports 3000 and 3001 before starting LAN mode." >&2
  exit 1
fi
forwarders=()
stop_forwarders() {
  for pid in "${forwarders[@]}"; do kill "$pid" 2>/dev/null || true; done
}
trap stop_forwarders EXIT
for port in 3000 3001; do
  socat "TCP4-LISTEN:$port,bind=$host,range=$network,reuseaddr,fork" "TCP4:127.0.0.1:$port" &
  forwarders+=("$!")
done
echo "Ollu on $network at http://$host:3000"
NEXT_PUBLIC_LAN_IP="$host" nub run dev
