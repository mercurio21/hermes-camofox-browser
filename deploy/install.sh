#!/bin/sh
# Brings /opt/camofox on a VM to the build of a channel: `install.sh stable` or `install.sh latest`.
#   stable = the main branch, latest = develop (the same names as the image tags).
# Nothing is built here: CI packs the code with node_modules and publishes it as a release (.github/workflows/vm-bundle.yml).
# Idempotent: when /opt/camofox/.version already equals the channel's VERSION it exits at once, so it is cheap to run on every VM start.
# Restarts hermes-camofox only when something changed. Run as root.
set -eu
channel=${1:-stable}
base=${CAMOFOX_BASE:-https://github.com/mercurio21/hermes-camofox-browser/releases/download}/$channel
dir=${CAMOFOX_DIR:-/opt/camofox}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

want=$(curl -fsSL --max-time 20 "$base/VERSION")
have=$(cat "$dir/.version" 2>/dev/null || true)
wrapper=${CAMOFOX_WRAPPER:-/usr/local/bin/hermes-camofox}
curl -fsSL --max-time 20 -o "$tmp/hermes-camofox" "$base/hermes-camofox"
if [ "$want" = "$have" ] && cmp -s "$tmp/hermes-camofox" "$wrapper"; then
  echo "camofox $channel is current ($have)"; exit 0
fi

if [ "$want" != "$have" ]; then
  curl -fsSL --max-time 300 -o "$tmp/camofox-vm.tar.gz" "$base/camofox-vm.tar.gz"
  mkdir "$tmp/new"
  tar -xzf "$tmp/camofox-vm.tar.gz" -C "$tmp/new"
  [ "$(cat "$tmp/new/VERSION")" = "$want" ]
  # Swap the directory: the old one stays as .old until the next run, so a bad bundle can be put back by hand.
  rm -rf "$dir.old"
  [ -d "$dir" ] && mv "$dir" "$dir.old"
  mv "$tmp/new" "$dir"
  cp "$dir/VERSION" "$dir/.version"
  chown -R "$(stat -c %u:%g "$dir.old" 2>/dev/null || echo 1000:1000)" "$dir"
fi
install -m 755 "$tmp/hermes-camofox" "$wrapper"
${CAMOFOX_RESTART:-systemctl restart hermes-camofox}
echo "camofox $channel: $have -> $want"
