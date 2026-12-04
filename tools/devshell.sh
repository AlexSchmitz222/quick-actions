#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
#
# Runs Quick Actions in a nested, isolated GNOME Shell – together with Media Deck from
# the sibling repository (if present) and its fake MPRIS player, to test the volume swipe.
#
# Own session bus, XDG_RUNTIME_DIR, settings (dconf) and data folder under
# ~/.cache/quick-actions-devshell – the real session and its extension list stay untouched.
# Only the PipeWire/PulseAudio sockets are shared (picture transport, volume).
# A nested shell gets no touchpad swipes; QUICK_ACTIONS_DEBUG=volume plays a volume swipe.
#
#   tools/devshell.sh                                    shell with both extensions, fake "Spotify"
#   QUICK_ACTIONS_DEBUG=volume tools/devshell.sh     volume swipe up after 10 s
#   QUICK_ACTIONS_DEBUG='press:<Shift><Super>s' tools/devshell.sh   press keys after 10 s
#   FAKE_PLAYER=Rhythmbox tools/devshell.sh              a player that plays on this computer
#   source ~/.cache/quick-actions-devshell/env       run gsettings / gnome-extensions against it
#   tools/devshell.sh --reset                            delete the test state
#
# Needs /usr/libexec/mutter-devkit (Debian/Ubuntu: mutter-dev-bin) to show a window.
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE="${QUICK_ACTIONS_DEVSHELL:-$HOME/.cache/quick-actions-devshell}"
MEDIA_DECK="${MEDIA_DECK:-$DIR/../media-deck}"
UUID="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["uuid"])' "$DIR/extension/metadata.json")"

if [[ "${1:-}" == "--reset" ]]; then
    rm -rf "$STATE"
    echo "Test state deleted: $STATE"
    exit 0
fi

if [[ "${1:-}" != "--inner" ]]; then
    [[ -x /usr/libexec/mutter-devkit ]] ||
        echo "Note: mutter-devkit missing (package mutter-dev-bin) – the shell runs invisibly." >&2

    REAL_RUNTIME="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
    if [[ -n "${WAYLAND_DISPLAY:-}" && "$WAYLAND_DISPLAY" != /* ]]; then
        export WAYLAND_DISPLAY="$REAL_RUNTIME/$WAYLAND_DISPLAY"
    fi

    # Started from a snap (e.g. VS Code)? Its schema and module paths break the system shell.
    unset GSETTINGS_SCHEMA_DIR GIO_MODULE_DIR GTK_PATH GTK_EXE_PREFIX GTK_IM_MODULE_FILE \
        GDK_PIXBUF_MODULE_FILE GDK_PIXBUF_MODULEDIR LOCPATH GIO_LAUNCHED_DESKTOP_FILE \
        GIO_LAUNCHED_DESKTOP_FILE_PID
    while IFS='=' read -r name _; do unset "$name"; done < <(env | grep -E '^SNAP')
    export XDG_DATA_DIRS=/usr/local/share:/usr/share

    # IMPORTANT: set before dbus-run-session, so services started over D-Bus
    # (dconf-service) only see the test state as well.
    mkdir -p "$STATE"/{config,data,cache,runtime/pulse}
    chmod 700 "$STATE" "$STATE/runtime"
    export XDG_CONFIG_HOME="$STATE/config"
    export XDG_DATA_HOME="$STATE/data"
    export XDG_CACHE_HOME="$STATE/cache"
    export XDG_RUNTIME_DIR="$STATE/runtime"
    # mutter-devkit sends the picture over PipeWire; Gvc needs the PulseAudio socket
    for sock in pipewire-0 pipewire-0-manager; do
        [[ -S "$REAL_RUNTIME/$sock" ]] && ln -sfn "$REAL_RUNTIME/$sock" "$XDG_RUNTIME_DIR/$sock"
    done
    [[ -S "$REAL_RUNTIME/pulse/native" ]] && ln -sfn "$REAL_RUNTIME/pulse/native" "$XDG_RUNTIME_DIR/pulse/native"
    export GSETTINGS_BACKEND=dconf
    unset DBUS_SESSION_BUS_ADDRESS

    "$DIR/tools/build.sh"
    [[ -x "$MEDIA_DECK/tools/build.sh" ]] && "$MEDIA_DECK/tools/build.sh"
    echo "Log: $STATE/shell.log"
    exec dbus-run-session -- "$0" --inner
fi

# ---- inside the own session bus

# safety net: never write to the real session
case "$XDG_CONFIG_HOME:$XDG_RUNTIME_DIR" in
    "$STATE/config:$STATE/runtime") ;;
    *) echo "Abort: test environment is not isolated" >&2; exit 1 ;;
esac

cat >"$STATE/env" <<EOF
unset GSETTINGS_SCHEMA_DIR GIO_MODULE_DIR
export DBUS_SESSION_BUS_ADDRESS='$DBUS_SESSION_BUS_ADDRESS'
export XDG_CONFIG_HOME='$XDG_CONFIG_HOME' XDG_DATA_HOME='$XDG_DATA_HOME'
export XDG_CACHE_HOME='$XDG_CACHE_HOME' XDG_RUNTIME_DIR='$XDG_RUNTIME_DIR'
export XDG_DATA_DIRS='$XDG_DATA_DIRS' GSETTINGS_BACKEND=dconf
EOF

mkdir -p "$XDG_DATA_HOME/gnome-shell/extensions"
ln -sfn "$DIR/extension" "$XDG_DATA_HOME/gnome-shell/extensions/$UUID"
enabled="'$UUID'"
if [[ -d "$MEDIA_DECK/extension" ]]; then
    ln -sfn "$MEDIA_DECK/extension" "$XDG_DATA_HOME/gnome-shell/extensions/media-deck@alexschmitz222.github.io"
    enabled="$enabled, 'media-deck@alexschmitz222.github.io'"
    gjs -m "$MEDIA_DECK/tools/fake-player.js" "${FAKE_PLAYER:-Spotify}" >"$STATE/fake-player.log" 2>&1 &
fi

gsettings set org.gnome.shell enabled-extensions "[$enabled]"
gsettings set org.gnome.shell disable-user-extensions false
gsettings set org.gnome.shell welcome-dialog-last-shown-version '999'

exec gnome-shell --devkit >"$STATE/shell.log" 2>&1
