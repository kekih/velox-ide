#!/usr/bin/env bash
set -euo pipefail

REPO="kekih/velox-ide"
INSTALL_BIN="/usr/local/bin/velox-ide-server"
CONFIG_DIR="/etc/velox-ide"
CONFIG_FILE="$CONFIG_DIR/server.json"
DATA_DIR="/var/lib/velox-ide"
SERVICE_FILE="/etc/systemd/system/velox-ide.service"
WORKSPACE_DIR="${VELOX_WORKSPACE:-$HOME}"

echo "=== Velox IDE Server (VPS/VDS Browser Edition) Installer ==="

if [ "$(id -u)" -ne 0 ]; then
  echo "Please run as root (sudo bash install.sh)"
  exit 1
fi

ARCH="$(uname -m)"
if [ "$ARCH" != "x86_64" ] && [ "$ARCH" != "amd64" ]; then
  echo "Unsupported architecture: $ARCH (x86_64 Linux supported)"
  exit 1
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

API_URL="https://api.github.com/repos/$REPO/releases?per_page=30"
echo "Fetching latest server release from $REPO..."

ASSET_URL="$(
  curl -fsSL "$API_URL" | python3 -c '
import json, sys
releases = json.load(sys.stdin)
for rel in releases:
    if rel.get("draft"):
        continue
    for asset in rel.get("assets", []):
        name = asset.get("name", "")
        if "velox-ide-server" in name and name.endswith(".tar.gz"):
            print(asset["browser_download_url"])
            sys.exit(0)
sys.exit(1)
'
)"

echo "Downloading: $ASSET_URL"
curl -fL "$ASSET_URL" -o "$TMP_DIR/velox-server.tar.gz"
tar -xzf "$TMP_DIR/velox-server.tar.gz" -C "$TMP_DIR"

BIN_PATH="$(find "$TMP_DIR" -type f -name 'velox-ide-server' | head -n 1)"
if [ -z "$BIN_PATH" ]; then
  echo "ERROR: velox-ide-server binary not found inside archive."
  exit 1
fi

install -m 0755 "$BIN_PATH" "$INSTALL_BIN"
mkdir -p "$CONFIG_DIR" "$DATA_DIR"

if [ ! -f "$CONFIG_FILE" ]; then
  echo "Initializing $CONFIG_FILE with strict Local + Tailscale policy..."
  "$INSTALL_BIN" --config "$CONFIG_FILE" --data-dir "$DATA_DIR" --workspace "$WORKSPACE_DIR" --init-config
fi

cat > "$SERVICE_FILE" <<'EOF'
[Unit]
Description=Velox IDE Headless Server (LAN & Tailscale Only)
After=network-online.target tailscaled.service
Wants=network-online.target

[Service]
Type=simple
User=root
Environment=VELOX_CONFIG=/etc/velox-ide/server.json
Environment=VELOX_DATA_DIR=/var/lib/velox-ide
ExecStart=/usr/local/bin/velox-ide-server --config /etc/velox-ide/server.json --data-dir /var/lib/velox-ide
Restart=on-failure
RestartSec=4
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now velox-ide.service
systemctl status velox-ide.service --no-pager -l || true

echo ""
echo "================================================================"
echo "Velox IDE Server installed and started!"
if command -v tailscale >/dev/null 2>&1; then
  TS_IP="$(tailscale ip -4 2>/dev/null | head -n 1 || true)"
  if [ -n "$TS_IP" ]; then
    echo "Tailscale URL : http://$TS_IP:8484/"
  fi
fi
echo "Local URL     : http://127.0.0.1:8484/"
echo "Config file   : $CONFIG_FILE"
echo "Logs / token  : journalctl -u velox-ide -n 40"
echo "================================================================"
