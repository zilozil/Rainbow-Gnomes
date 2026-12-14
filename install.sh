#!/usr/bin/env bash
# Rainbow Gnomes - install / update script
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail

UUID="rainbow-gnomes@zilozil"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST_DIR="${XDG_DATA_HOME:-${HOME}/.local/share}/gnome-shell/extensions/${UUID}"

mkdir -p "${DEST_DIR}"

cp "${SRC_DIR}/extension.js" "${DEST_DIR}/"
cp "${SRC_DIR}/prefs.js" "${DEST_DIR}/"
cp "${SRC_DIR}/metadata.json" "${DEST_DIR}/"
mkdir -p "${DEST_DIR}/schemas"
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
