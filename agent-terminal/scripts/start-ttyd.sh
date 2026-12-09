#!/usr/bin/env bash
# ttyd on loopback, overlay proxy on loopback, nginx on 7681.
# nginx admits only the Supervisor ingress proxy unless 7681 is published.
set -euo pipefail

if [ -f /usr/lib/bashio/bashio.sh ]; then
    # shellcheck disable=SC1091
    source /usr/lib/bashio/bashio.sh
    set -euo pipefail
fi

workdir=${GROK_TTYD_WORKDIR:-/config}
cmd=${GROK_TTYD_CMD:-grok}
theme=${GROK_TTYD_THEME:-}

# Fail closed. Only a numeric published host port, or a run with no
# Supervisor at all, opens the terminal to every client.
open_gate=/run/grok-terminal/allow-any-client.conf
rm -f "$open_gate"
allow_all=false
host_port=""
if [ -z "${SUPERVISOR_TOKEN:-}" ]; then
    allow_all=true
    echo "No Supervisor: web terminal reachable from any address (local test run)"
elif declare -F bashio::addon.port >/dev/null 2>&1; then
    host_port=$(bashio::addon.port 7681/tcp 2>/dev/null) || host_port=""
    if [[ "$host_port" =~ ^[0-9]+$ ]]; then
        allow_all=true
        echo "WARNING: Port 7681 is published on the host (${host_port}): anyone who can reach it gets a root shell with no login (see DOCS.md)"
    fi
fi
if [ "$allow_all" = true ]; then
    mkdir -p "$(dirname "$open_gate")"
    printf 'allow all;\n' > "$open_gate"
fi

ttyd \
  --port 7682 \
  --interface 127.0.0.1 \
  --writable \
  --ping-interval 30 \
  --client-option enableReconnect=true \
  --client-option reconnect=10 \
  --client-option reconnectInterval=5 \
  --client-option "theme=${theme}" \
  --client-option fontSize=14 \
  --client-option macOptionClickForcesSelection=true \
  tmux new-session -A -s grok -c "$workdir" "$cmd" &

for _ in $(seq 1 20); do
  if (echo >/dev/tcp/127.0.0.1/7682) >/dev/null 2>&1; then
    break
  fi
  sleep 0.25
done

nginx -c /opt/scripts/nginx.conf \
  || { echo "nginx failed to start; the web terminal would be unreachable" >&2; exit 1; }

exec python3 /opt/scripts/overlay_proxy.py --bind 127.0.0.1 --listen 7683 --upstream 7682
