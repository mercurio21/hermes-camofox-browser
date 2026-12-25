#!/bin/sh
# Keeps the camofox server and its Camoufox browser on a VM at the build of a channel (stable = main, latest = develop).
#   install.sh <channel>         install the hermes-camofox-update service, start it in the background, return at once
#   install.sh <channel> --now   do the update in the foreground (the service runs this; also for image builds)
# The server bundle names its browser in deploy/browser.env, so replacing /opt/camofox switches both together.
# Log: journalctl -u hermes-camofox-update. Run as root.
set -eu
channel=${1:-stable}
case "$channel" in stable|latest) ;; *) echo "channel must be stable or latest, got $channel" >&2; exit 2 ;; esac

repo=${CAMOFOX_REPO_URL:-https://github.com/mercurio21/hermes-camofox-browser}
base=${CAMOFOX_BASE:-$repo/releases/download}
upstream=${CAMOUFOX_UPSTREAM:-https://github.com/daijro/camoufox/releases/download}
dir=${CAMOFOX_DIR:-/opt/camofox}
browsers=${CAMOUFOX_DIR:-/opt/camoufox}
wrapper=${CAMOFOX_WRAPPER:-/usr/local/bin/hermes-camofox}
updater=${CAMOFOX_UPDATER:-/usr/local/sbin/hermes-camofox-update}
unit=${CAMOFOX_UNIT:-/etc/systemd/system/hermes-camofox-update.service}
user=${CAMOFOX_USER:-ubuntu}
home=${CAMOFOX_HOME:-/home/$user}
health=${CAMOFOX_HEALTH:-http://127.0.0.1:9377/health}
profile=$home/.camofox/firefox-profile
legacy=$home/.cache/camoufox

if [ "${2:-}" != --now ]; then
  # Rename over the old file: a running update keeps reading its own copy.
  cp "$0" "$updater.new"; chmod 755 "$updater.new"; mv "$updater.new" "$updater"
  cat > "$unit.new" <<EOF
[Unit]
Description=Update of the camofox server and browser ($channel)
Wants=network-online.target
After=network-online.target
StartLimitIntervalSec=0
[Service]
Type=oneshot
Environment=CAMOFOX_BASE=$base
ExecStart=$updater $channel --now
Restart=on-failure
RestartSec=60
# 3 = a retry cannot help (no disk space, build already rejected)
RestartPreventExitStatus=3
Nice=10
[Install]
WantedBy=multi-user.target
EOF
  mv "$unit.new" "$unit"
  systemctl daemon-reload
  systemctl enable -q hermes-camofox-update
  systemctl start --no-block hermes-camofox-update
  echo "camofox $channel: update runs in the background (journalctl -u hermes-camofox-update)"
  exit 0
fi

say() { echo "camofox $channel: $*"; }
as_user() { if [ "$(id -u)" = 0 ]; then runuser -u "$user" -- "$@"; else "$@"; fi; }
own() { [ "$(id -u)" != 0 ] || chown -R "$user:" "$@"; }
free_mb() { df -Pm "$1" | awk 'NR==2 {print $4}'; }

# GitHub drops connections on some networks: resume and retry. $1 url, $2 file, $3 attempts
fetch() {
  n=0
  while :; do
    curl -fsSL -C - --connect-timeout 15 --speed-limit 20000 --speed-time 30 -o "$2" "$1" && return 0
    rc=$?; n=$((n + 1))
    [ "$rc" != 22 ] && [ "$n" -lt "$3" ] || return "$rc"
    sleep "${CAMOFOX_RETRY_SLEEP:-3}"
  done
}

# Name of the browser directory a server tree wants; empty for a bundle older than browser.env.
browser_of() { [ ! -f "$1/deploy/browser.env" ] || (. "$1/deploy/browser.env"; echo "$BROWSER_VERSION-$BROWSER_RELEASE"); }

# The browser is closed: the server does not listen, or says so itself. No answer from a listening server = busy.
idle() {
  rc=0; out=$(curl -s -m 5 "$health") || rc=$?
  [ "$rc" != 7 ] || return 0
  case "$out" in *'"browserRunning":false'*) return 0 ;; *) return 1 ;; esac
}

mkdir -p "$browsers"
tmp=$(mktemp -d "$browsers/.work.XXXXXX")
stopped=
trap 'rm -rf "$tmp"; [ -z "$stopped" ] || systemctl start hermes-camofox' EXIT
trap 'exit 1' INT TERM
# Left by a run that was killed.
find "$browsers" -maxdepth 1 -name '.work.*' ! -path "$tmp" -exec rm -rf {} +

have=$(cat "$dir/.version" 2>/dev/null || true)
have_browser=$(browser_of "$dir")

# A VM without any browser: a page opened now would make camoufox-js download a build of its own choice.
if [ -z "$have_browser" ] && [ ! -f "$legacy/version.json" ]; then
  say "no browser yet, the server waits for the first install"
  systemctl stop hermes-camofox || true
fi

fetch "$base/$channel/VERSION" "$tmp/VERSION" 10
want=$(cat "$tmp/VERSION")
if [ "$want" = "$have" ] && [ -n "$have_browser" ] && [ -f "$browsers/$have_browser/version.json" ]; then
  say "current ($have, browser $have_browser)"
  systemctl start hermes-camofox
  exit 0
fi
if [ "$want" = "$(cat "$browsers/.rejected" 2>/dev/null || true)" ]; then
  say "$want failed its check on this VM before, staying on ${have:-nothing}"; exit 3
fi

fetch "$base/$channel/camofox-vm.tar.gz" "$tmp/server.tar.gz" 20
mkdir "$tmp/server"
tar -xzf "$tmp/server.tar.gz" -C "$tmp/server"
rm "$tmp/server.tar.gz"
[ "$(cat "$tmp/server/VERSION")" = "$want" ] || { say "the release changed during the download"; exit 1; }
. "$tmp/server/deploy/browser.env"
browser=$BROWSER_VERSION-$BROWSER_RELEASE

profile_mb=0
[ "$browser" = "$have_browser" ] || [ ! -d "$profile" ] || profile_mb=$(du -sm "$profile" | cut -f1)

if [ ! -f "$browsers/$browser/version.json" ]; then
  zip=$browsers/$BROWSER_ASSET.part
  got_mb=0; [ ! -f "$zip" ] || got_mb=$(du -m "$zip" | cut -f1)
  need=$((BROWSER_ZIP_MB - got_mb + BROWSER_UNPACKED_MB + profile_mb + 500))
  if [ "$(free_mb "$browsers")" -lt "$need" ]; then
    say "browser $browser needs $need MB free, there are $(free_mb "$browsers"); staying on ${have:-nothing}"; exit 3
  fi
  say "downloading browser $browser"
  # Our copy first: upstream renames and removes assets.
  fetch "$base/browser-$browser/$BROWSER_ASSET" "$zip" 40 || fetch "$upstream/v$browser/$BROWSER_ASSET" "$zip" 40
  echo "$BROWSER_SHA256  $zip" | sha256sum -c --quiet - || { rm -f "$zip"; say "browser checksum mismatch"; exit 1; }
  mkdir "$tmp/browser"
  unzip -q "$zip" -d "$tmp/browser"
  rm "$zip"
  chmod -R 755 "$tmp/browser"
  # Since beta.45 the binary is camoucat-bin, camoufox-js starts camoufox-bin.
  [ -e "$tmp/browser/camoufox-bin" ] || ln -s camoucat-bin "$tmp/browser/camoufox-bin"
  # camoufox-js reads the version from here; written last, it also marks a complete directory.
  printf '{"version":"%s","release":"%s"}\n' "$BROWSER_VERSION" "$BROWSER_RELEASE" > "$tmp/browser/version.json"
  own "$tmp/browser"
  rm -rf "${browsers:?}/$browser"
  mv "$tmp/browser" "$browsers/$browser"
fi

cp "$tmp/server/VERSION" "$tmp/server/.version"
own "$tmp/server"
if ! idle; then
  say "$want is ready, waiting until the browser is closed"
  while ! idle; do sleep "${CAMOFOX_IDLE_SLEEP:-30}"; done
fi

systemctl stop hermes-camofox || true
stopped=1
backup=
if [ "$browser" != "$have_browser" ] && [ -d "$profile" ]; then
  # A newer Firefox rewrites the profile and an older one may refuse it afterwards.
  backup=$profile.bak
  rm -rf "$backup"; cp -a "$profile" "$backup"
fi
[ ! -f "$wrapper" ] || cp -p "$wrapper" "$tmp/wrapper"
if [ -d "$dir" ]; then rm -rf "$dir.old"; mv "$dir" "$dir.old"; fi
mv "$tmp/server" "$dir"
install -m 755 "$dir/deploy/hermes-camofox" "$wrapper"

check() { as_user env HOME="$home" CAMOUFOX_INSTALL_DIR="$browsers/$browser" CAMOFOX_USER_DATA_DIR="$profile" node "$dir/deploy/smoke.mjs"; }
if check || check; then
  rm -f "$browsers/.rejected"
  say "${have:-nothing} -> $want, browser ${have_browser:-unmanaged} -> $browser"
  # Keep the browsers of this build and of the previous one.
  previous=$(browser_of "$dir.old")
  for b in "$browsers"/*; do
    case "$(basename "$b")" in "$browser"|"${previous:-$browser}") ;; *) rm -rf "$b" ;; esac
  done
  exit 0
fi

echo "$want" > "$browsers/.rejected"
if [ -d "$dir.old" ]; then
  rm -rf "$dir"; mv "$dir.old" "$dir"
  [ ! -f "$tmp/wrapper" ] || install -m 755 "$tmp/wrapper" "$wrapper"
fi
if [ -n "$backup" ]; then rm -rf "$profile"; mv "$backup" "$profile"; fi
say "$want does not open a page on this VM, put back ${have:-the previous server}"
exit 3
