#!/usr/bin/env bash
# Rainbow Gnomes - install / update script
# Installs the correct variant for your GNOME Shell version:
#   - GNOME Shell 42-44 (e.g. Zorin OS 17): legacy variant
#   - GNOME Shell 45+   (e.g. Zorin OS 18): ESM variant
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail

UUID="rainbow-gnomes@zilozil"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST_DIR="${XDG_DATA_HOME:-${HOME}/.local/share}/gnome-shell/extensions/${UUID}"

detect_gnome_major() {
    local version=""
    if command -v gnome-shell >/dev/null 2>&1; then
        version="$(gnome-shell --version 2>/dev/null | grep -oE '[0-9]+' | head -1 || true)"
    fi
    echo "${version:-0}"
}

MAJOR="$(detect_gnome_major)"
if [ "${MAJOR}" -ge 45 ] 2>/dev/null; then
    VARIANT="esm"
    echo "Detected GNOME Shell ${MAJOR}: installing ESM variant (GNOME 45+)"
else
    VARIANT="legacy"
    if [ "${MAJOR}" -eq 0 ]; then
        echo "warning: could not detect GNOME Shell version, defaulting to legacy variant" >&2
    else
        echo "Detected GNOME Shell ${MAJOR}: installing legacy variant (GNOME 42-44)"
    fi
fi

mkdir -p "${DEST_DIR}/schemas"

if [ "${VARIANT}" = "esm" ]; then
    cp "${SRC_DIR}/esm/extension.js" "${DEST_DIR}/extension.js"
    cp "${SRC_DIR}/esm/prefs.js" "${DEST_DIR}/prefs.js"
else
    cp "${SRC_DIR}/extension.js" "${DEST_DIR}/extension.js"
    cp "${SRC_DIR}/prefs.js" "${DEST_DIR}/prefs.js"
fi

cp "${SRC_DIR}/metadata.json" "${DEST_DIR}/"
cp "${SRC_DIR}/schemas/org.gnome.shell.extensions.rainbow-gnomes.gschema.xml" "${DEST_DIR}/schemas/"

if command -v glib-compile-schemas >/dev/null 2>&1; then
    glib-compile-schemas "${DEST_DIR}/schemas"
else
    echo "warning: glib-compile-schemas not found, schema was not compiled" >&2
fi

echo "Installed to ${DEST_DIR}"

if command -v gnome-extensions >/dev/null 2>&1; then
    gnome-extensions enable "${UUID}" 2>/dev/null || true
fi

echo "Done. If icons do not change yet:"
echo "  - X11: press Alt+F2, type 'r', press Enter to restart GNOME Shell"
echo "  - Wayland: log out and back in"
echo "  - then run: gnome-extensions enable ${UUID}"
echo "Check the log with: journalctl --user -u org.gnome.Shell -g rainbow-gnomes | tail"
