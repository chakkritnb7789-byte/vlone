#!/bin/bash
# Install or update VLONE from GitHub main on Debian 13.
set -Eeuo pipefail
umask 022
export PATH=/usr/sbin:/usr/bin:/sbin:/bin

die() { printf 'VLONE: %s\n' "$*" >&2; exit 1; }
[[ $EUID == 0 ]] || die 'Run as root.'
. /etc/os-release
[[ $ID == debian && $VERSION_ID == 13 ]] || die 'Debian 13 is required.'
[[ -d /run/systemd/system ]] || die 'Boot the host with systemd first.'
case "$(dpkg --print-architecture)" in
  amd64) arch=x64 ;;
  arm64) arch=arm64 ;;
  *) die 'Supported architectures: amd64 and arm64.' ;;
esac
exec 9>/run/vlone-install.lock
flock -n 9 || die 'Another installation is running.'

base=/opt/vlone
state=/var/lib/vlone
config=/etc/vlone/vlone.env
unit=/etc/systemd/system/vlone.service
repo=https://github.com/chakkritnb7789-byte/vlone.git
[[ ! -e $base/current || -L $base/current ]] || die "$base/current must be a symlink."
[[ ! -e $unit || -L $base/current ]] || die "An unmanaged unit already exists at $unit."
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends ca-certificates curl git xz-utils openssl libstdc++6 passwd util-linux

if ! id vlone >/dev/null 2>&1; then
  useradd --system --user-group --home-dir "$state" --no-create-home --shell /usr/sbin/nologin vlone
fi
[[ $(id -gn vlone) == vlone && $(getent passwd vlone | cut -d: -f6,7) == "$state:/usr/sbin/nologin" ]] ||
  die 'Existing vlone user is not the expected service account.'
install -d -m 0755 "$base" "$base/releases"
install -d -m 0700 /etc/vlone
install -d -m 0700 -o vlone -g vlone "$state"
work=$(mktemp -d)
release=$(mktemp -d "$base/releases/build.XXXXXXXX")
cleanup() {
  rm -rf -- "$work"
  if [[ $(readlink "$base/current" || true) != "$release" ]]; then
    rm -rf -- "$release"
  fi
}
trap cleanup EXIT
chmod 755 "$release"
cd "$work"
git clone --depth 1 --branch main --no-checkout "$repo" source
git -C source rev-parse HEAD > "$release/COMMIT"
git -C source archive HEAD -- server.js db.js auth.js inventory.js operations.js shipping.js svg.js package.json package-lock.json public thai-areas.json thai-areas.LICENSE |
  tar -x -C "$release"

# Use a private Node runtime so other services keep their existing Node version.
dist=https://nodejs.org/dist/latest-v24.x
download() { curl --proto '=https' -fsSL --retry 3 "$1" -o "$2"; }
download "$dist/SHASUMS256.txt" sums
grep -E "  node-v24[.][0-9]+[.][0-9]+-linux-$arch[.]tar[.]xz$" sums > selected
archive=$(awk '{print $2}' selected)
[[ $(wc -l < selected) == 1 ]] || die 'Unexpected Node download manifest.'
download "$dist/$archive" "$archive"
sha256sum -c selected
mkdir "$release/runtime"
tar -xJf "$archive" --no-same-owner --strip-components=1 -C "$release/runtime"
export PATH="$release/runtime/bin:$PATH"
cd "$release"
npm ci --omit=dev --include=optional --ignore-scripts --no-audit --no-fund
mkdir -p data
runuser -u vlone -- env PATH="$PATH" HOME="$state" DB_PATH=:memory: NODE_ENV=test \
  ADMIN_EMAIL=check@example.org ADMIN_PASSWORD="$(openssl rand -hex 20)" \
  "$release/runtime/bin/node" -e "import('./server.js').then(()=>console.log('VLONE startup check passed'))"

if [[ ! -f $config ]]; then
  # Only trust the tunnel connector, never every client on the LAN.
  proxy=${TUNNEL_IP:-loopback}
  if [[ $proxy != loopback ]]; then
    node -e 'process.exit(require("node:net").isIP(process.argv[1]) ? 0 : 1)' -- "$proxy" ||
      die 'TUNNEL_IP must be an IP address.'
  fi
  (
    umask 077
    password=$(openssl rand -hex 24)
    cat > "$config.new" <<ENV
NODE_ENV=production
PORT=3000
DB_PATH=$state/vlone.db
TRUST_PROXY=$proxy
ADMIN_EMAIL=admin@vlone.local
ADMIN_PASSWORD=$password
ENV
    mv "$config.new" "$config"
  )
fi
chmod 600 "$config"
port=$(sed -n 's/^PORT=//p' "$config")
[[ $port =~ ^[1-9][0-9]{0,4}$ && $port -le 65535 ]] || die "Check PORT in $config"
previous=$(readlink "$base/current" || true)
if [[ -f $unit ]]; then cp "$unit" "$work/previous.service"; fi
cat > "$work/vlone.service" <<'UNIT'
[Unit]
Description=VLONE store
After=network.target

[Service]
Type=simple
User=vlone
Group=vlone
WorkingDirectory=/opt/vlone/current
EnvironmentFile=/etc/vlone/vlone.env
ExecStart=/opt/vlone/current/runtime/bin/node /opt/vlone/current/server.js
Restart=on-failure
RestartSec=5
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/vlone

[Install]
WantedBy=multi-user.target
UNIT

switch_to() {
  ln -sfn "$1" "$base/current.next" && mv -Tf "$base/current.next" "$base/current"
}
activate() {
  systemctl daemon-reload &&
    systemctl enable vlone.service &&
    systemctl restart vlone.service
}
healthy() {
  local i
  for i in {1..30}; do
    if curl --noproxy '*' -fs --max-time 2 "http://127.0.0.1:$port/api/health" | grep -q '"ok":true' &&
       systemctl is-active --quiet vlone.service; then return 0; fi
    sleep 1
  done
  return 1
}
if [[ -f $state/vlone.db ]]; then
  install -d -m 0700 /var/backups/vlone
  backup=/var/backups/vlone/$(date -u +%Y%m%dT%H%M%SZ).db
  node -e "const {DatabaseSync,backup}=require('node:sqlite'); const db=new DatabaseSync(process.argv[1],{readOnly:true}); backup(db,process.argv[2]).then(()=>db.close())" "$state/vlone.db" "$backup"
fi
install -m 0644 "$work/vlone.service" "$unit"
switch_to "$release"
if ! activate || ! healthy; then
  journalctl -u vlone.service -n 25 --no-pager || true
  if [[ -n $previous && -f $work/previous.service ]]; then
    switch_to "$previous"
    install -m 0644 "$work/previous.service" "$unit"
    activate && healthy || die 'Rollback failed. Inspect journalctl -u vlone.'
    die 'Update failed. Previous release restarted.'
  fi
  systemctl disable --now vlone.service || true
  die 'Startup failed. Check the port and service logs, then run the installer again.'
fi
printf 'VLONE %s running on port %s\n' "$(cat COMMIT)" "$port"
printf 'Initial login (root only): grep "^ADMIN_" %s\n' "$config"
printf 'Change your password in the admin account after signing in.\n'
