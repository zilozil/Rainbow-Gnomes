# Rainbow Gnomes

A GNOME Shell extension (built for Zorin OS) that rethemes **every app icon on
the dash** with a customizable **2, 3 or 4 color theme**.

- Each icon's **dominant color** is detected (hue/saturation weighted histogram).
- The icon is then remapped onto the palette colors closest to that dominant
  color, so different icons pick up different colors from the same theme.
- **Gradients are removed**: every pixel is quantized to a flat theme color, so
  icons get a clean flat look instead of glossy gradients.
- Toggle *Remove gradients* off for a smooth luminance-ramp look across the
  palette instead.

## Compatibility

| GNOME Shell | Zorin OS | Variant |
| --- | --- | --- |
| 45, 46, 47, 48 | Zorin OS 18 | `esm/extension.js` (ESM) |
| 42, 43, 44 | Zorin OS 17 | `extension.js` (legacy) |

The install script picks the right variant automatically.

## Installation

```bash
git clone https://github.com/zilozil/Rainbow-Gnomes.git
cd Rainbow-Gnomes
./install.sh
```

The script copies the extension to
`~/.local/share/gnome-shell/extensions/rainbow-gnomes@zilozil/` and compiles
the settings schema.

Then:

- **X11**: press `Alt+F2`, type `r`, press `Enter` to restart GNOME Shell.
- **Wayland**: log out and log back in.
- Enable it:

```bash
gnome-extensions enable rainbow-gnomes@zilozil
```

On Zorin OS you can also enable it with *Extension Manager* or *Zorin Appearance
> Extensions*.

## Customization

Open the extension preferences (Extension Manager → Rainbow Gnomes → gear icon):

| Setting | Description |
| --- | --- |
| Colors per theme | Choose a **2**, **3** or **4** color theme |
| 2/3/4-color palette | Comma-separated hex colors, e.g. `#ff5f6d, #ffc371` |
| Remove gradients | On: flat quantized colors (no gradients). Off: smooth ramp across the palette |

Or use `gsettings` directly:

```bash
SCHEMA=org.gnome.shell.extensions.rainbow-gnomes
gsettings set $SCHEMA color-count "4"
gsettings set $SCHEMA theme-4-colors "#f857a6,#ff5858,#ffc371,#38b6ff"
gsettings set $SCHEMA remove-gradients true
```

Changes apply live — no shell restart needed.

## How it works

1. The extension scans the shell UI (dash, dash-to-dock/dash-to-panel style
   docks / Zorin Taskbar, and app grid containers) for `St.Icon` actors showing
   non-symbolic app icons.
2. For each icon it loads the original texture through `GdkPixbuf`, computes the
   dominant color, and rebuilds the icon so every pixel snaps to the palette
   color nearest to it (flat mode) or follows a luminance ramp across the
   palette (ramp mode).
3. The recolored icon is cached and swapped in via `Gio.BytesIcon`. Symbolic
   (monochrome) system icons are left untouched.
4. Changing the theme, the palettes, or the icon theme clears the cache and
   recolors everything immediately.

## Troubleshooting

1. Check the extension loaded and processed icons:

   ```bash
   gnome-extensions info rainbow-gnomes@zilozil
   journalctl --user -u org.gnome.Shell -g rainbow-gnomes --no-pager | tail -20
   ```

   You should see `enabled, recolored N app icon(s)`. If you see
   `skipped icon (...)` lines, the reason is printed there.

2. Make sure you restarted the shell after installing (Wayland: log out/in).

3. If the extension shows as *incompatible*, re-run `./install.sh` — it picks
   the correct code variant for your GNOME Shell version.

## Uninstall

```bash
gnome-extensions disable rainbow-gnomes@zilozil
rm -rf ~/.local/share/gnome-shell/extensions/rainbow-gnomes@zilozil
```

## License

GPL-3.0-or-later, see [LICENSE](LICENSE).
