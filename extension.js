// Rainbow Gnomes - recolor dash app icons with a customizable 2/3/4 color palette
// Legacy variant for GNOME Shell 42-44 (Zorin OS 17). ESM variant lives in esm/.
// SPDX-License-Identifier: GPL-3.0-or-later

const { GdkPixbuf, Gio, GLib, St } = imports.gi;

const ExtensionUtils = imports.misc.extensionUtils;
const Main = imports.ui.main;

const TARGET_CLASS_RE = /(dash|app-well|icon-grid|dashtopanel|taskbar|dock|zorin)/i;
const CACHE_LIMIT = 400;
const MIN_ICON_SIZE = 32;

let _settings = null;
let _iconThemeSettings = null;
let _connections = [];
let _scanTimeoutId = 0;
let _fingerprint = '';

const _origIcons = new Map();
const _touchedActors = new Set();
const _iconCache = new Map();
const _ourIcons = new Set();
const _themedFileCache = new Map();
const _failedIcons = new Set();

function init() {
}

function enable() {
    _settings = ExtensionUtils.getSettings();
    _connections = [];
    _scanTimeoutId = 0;

    _fingerprint = computeFingerprint();

    _connections.push([_settings, _settings.connect('changed', () => refreshAll())]);

    try {
        _iconThemeSettings = Gio.Settings.new('org.gnome.desktop.interface');
        _connections.push([_iconThemeSettings,
            _iconThemeSettings.connect('changed::icon-theme', () => refreshAll())]);
    } catch (e) {
        _iconThemeSettings = null;
    }

    if (Main.overview)
        _connections.push([Main.overview, Main.overview.connect('showing', () => scanIcons())]);

    _scanTimeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 5, () => {
        scanIcons();
        return GLib.SOURCE_CONTINUE;
    });

    refreshAll();
    log(`[rainbow-gnomes] enabled, recolored ${_touchedActors.size} app icon(s)`);
}

function disable() {
    for (const [obj, id] of _connections) {
        try {
            obj.disconnect(id);
        } catch (e) {
        }
    }
    _connections = [];

    if (_scanTimeoutId) {
        GLib.source_remove(_scanTimeoutId);
        _scanTimeoutId = 0;
    }

    for (const actor of [..._touchedActors]) {
        const orig = _origIcons.get(actor);
        if (orig && actor.gicon !== orig)
            actor.gicon = orig;
        if (actor._rgDestroyId) {
            try {
                actor.disconnect(actor._rgDestroyId);
            } catch (e) {
            }
            delete actor._rgDestroyId;
        }
    }

    _origIcons.clear();
    _touchedActors.clear();
    _iconCache.clear();
    _ourIcons.clear();
    _themedFileCache.clear();
    _failedIcons.clear();
    _settings = null;
    _iconThemeSettings = null;
}

function computeFingerprint() {
    const theme = _iconThemeSettings ? _iconThemeSettings.get_string('icon-theme') : 'hicolor';
    return [
        _settings.get_string('color-count'),
        _settings.get_string('theme-2-colors'),
        _settings.get_string('theme-3-colors'),
        _settings.get_string('theme-4-colors'),
        _settings.get_boolean('remove-gradients') ? 'flat' : 'ramp',
        theme,
    ].join('|');
}

function refreshAll() {
    if (!_settings)
        return;

    const fingerprint = computeFingerprint();
    const changed = fingerprint !== _fingerprint;
    _fingerprint = fingerprint;

    if (changed) {
        _iconCache.clear();
        _themedFileCache.clear();
        _failedIcons.clear();
        for (const actor of _touchedActors) {
            const orig = _origIcons.get(actor);
            if (orig)
                actor.gicon = orig;
        }
    }

    scanIcons();
    log(`[rainbow-gnomes] recolored ${_touchedActors.size} app icon(s)`);
}

function scanIcons() {
    if (!Main.layoutManager || !Main.layoutManager.uiGroup)
        return;
    walkTree(Main.layoutManager.uiGroup);
}

function walkTree(actor) {
    if (actor instanceof St.Icon)
        processIcon(actor);
    const children = actor.get_children();
    for (let i = 0; i < children.length; i++)
        walkTree(children[i]);
}

function processIcon(actor) {
    if (_touchedActors.has(actor)) {
        if (!actor._rgDestroyId) {
            actor._rgDestroyId = actor.connect('destroy', () => {
                _origIcons.delete(actor);
                _touchedActors.delete(actor);
            });
        }
    } else {
        const orig = actor.gicon;
        if (!orig || isSymbolicIcon(orig))
            return;
        if (actor.get_parent() && !hasTargetAncestor(actor))
            return;
        if (actor.icon_size <= 0)
            return;
        _origIcons.set(actor, orig);
        _touchedActors.add(actor);
        actor._rgDestroyId = actor.connect('destroy', () => {
            _origIcons.delete(actor);
            _touchedActors.delete(actor);
        });
    }

    let orig = _origIcons.get(actor);
    const current = actor.gicon;
    if (orig && current !== orig && current && !isOurIcon(current) && !isSymbolicIcon(current)) {
        orig = current;
        _origIcons.set(actor, orig);
    }
    if (!orig)
        return;

    const scale = actor.get_scale_factor ? Math.max(1, actor.get_scale_factor()) : 1;
    const size = actor.icon_size > 0 ? actor.icon_size : 48;
    const recolored = recolorGicon(orig, size, scale);
    if (recolored && actor.gicon !== recolored)
        actor.gicon = recolored;
}

function hasTargetAncestor(actor) {
    let parent = actor.get_parent();
    while (parent) {
        let cls = '';
        if (parent.get_style_class_name)
            cls = parent.get_style_class_name() || '';
        if (TARGET_CLASS_RE.test(cls))
            return true;
        if (parent === Main.layoutManager.uiGroup)
            return false;
        parent = parent.get_parent();
    }
    return false;
}

function isSymbolicIcon(gicon) {
    if (gicon instanceof Gio.ThemedIcon)
        return gicon.get_names().some(name => name.endsWith('-symbolic'));
    if (gicon instanceof Gio.FileIcon) {
        const base = gicon.get_file().get_basename() || '';
        return /symbolic/i.test(base);
    }
    return false;
}

function isOurIcon(gicon) {
    return _ourIcons.has(gicon);
}

function recolorGicon(gicon, size, scale) {
    let key = null;
    try {
        key = `${_fingerprint}|${size}|${scale}|${gicon.to_string()}`;
    } catch (e) {
        return null;
    }

    if (_iconCache.has(key))
        return _iconCache.get(key);

    const renderSize = Math.max(MIN_ICON_SIZE, Math.round(size * scale));
    let pixbuf = null;
    try {
        pixbuf = loadPixbuf(gicon, renderSize);
    } catch (e) {
        pixbuf = null;
    }
    if (!pixbuf) {
        noteFailure(key, 'texture could not be loaded');
        return null;
    }

    let out = null;
    try {
        out = processPixbuf(pixbuf, currentPalette(), _settings.get_boolean('remove-gradients'));
    } catch (e) {
        noteFailure(key, `pixel processing failed: ${e}`);
        return null;
    }

    const icon = pixbufToIcon(out);
    if (!icon) {
        noteFailure(key, 'PNG encoding failed');
        return null;
    }

    if (_iconCache.size >= CACHE_LIMIT)
        _iconCache.clear();
    _iconCache.set(key, icon);
    _ourIcons.add(icon);
    return icon;
}

function noteFailure(key, reason) {
    if (_failedIcons.has(key))
        return;
    _failedIcons.add(key);
    log(`[rainbow-gnomes] skipped icon (${reason}): ${key}`);
}

function loadPixbuf(gicon, size) {
    let stream = null;

    if (gicon instanceof Gio.BytesIcon) {
        stream = Gio.MemoryInputStream.new_from_bytes(gicon.get_bytes());
    } else if (gicon instanceof Gio.FileIcon) {
        stream = gicon.get_file().read(null);
    } else if (gicon instanceof Gio.ThemedIcon) {
        const file = resolveThemedIconFile(gicon.get_names());
        if (!file)
            return null;
        stream = file.read(null);
    } else {
        return null;
    }

    if (!stream)
        return null;

    return GdkPixbuf.Pixbuf.new_from_stream_at_scale(stream, size, size, true, null);
}

function currentIconThemeName() {
    try {
        if (_iconThemeSettings)
            return _iconThemeSettings.get_string('icon-theme');
    } catch (e) {
    }
    return 'hicolor';
}

function resolveThemedIconFile(names) {
    const cacheKey = `${currentIconThemeName()}|${names.join('|')}`;
    if (_themedFileCache.has(cacheKey))
        return _themedFileCache.get(cacheKey);

    const file = resolveWithStIconTheme(names) || resolveThemedIconFileManual(names);
    _themedFileCache.set(cacheKey, file);
    return file;
}

function resolveWithStIconTheme(names) {
    if (!St.IconTheme || !St.IconTheme.get_default)
        return null;
    try {
        const theme = St.IconTheme.get_default();
        if (!theme)
            return null;
        for (const name of names) {
            const info = theme.lookup_icon(name, 96, St.IconLookupFlags.USE_BUILTIN);
            if (!info)
                continue;
            const filename = info.get_filename();
            if (filename)
                return Gio.File.new_for_path(filename);
        }
    } catch (e) {
        return null;
    }
    return null;
}

function resolveThemedIconFileManual(names) {
    const theme = currentIconThemeName();
    const themes = [theme];
    for (const inherited of themeInherits(theme))
        if (!themes.includes(inherited))
            themes.push(inherited);
    for (const fallback of ['hicolor', 'Adwaita', 'gnome', 'Adwaita-maia', 'Yaru'])
        if (!themes.includes(fallback))
            themes.push(fallback);

    const bases = [
        GLib.build_filenamev([GLib.get_home_dir(), '.icons']),
        GLib.build_filenamev([GLib.get_home_dir(), '.local', 'share', 'icons']),
        '/usr/share/icons',
        '/usr/share/pixmaps',
    ];
    const extensions = ['.svg', '.png', '.xpm'];

    for (const name of names) {
        for (const base of bases) {
            for (const ext of extensions) {
                const path = GLib.build_filenamev([base, `${name}${ext}`]);
                if (GLib.file_test(path, GLib.FileTest.EXISTS))
                    return Gio.File.new_for_path(path);
            }

            for (const themeName of themes) {
                const themeDir = GLib.build_filenamev([base, themeName]);
                if (!GLib.file_test(themeDir, GLib.FileTest.IS_DIR))
                    continue;

                const candidates = [];
                const subDirs = listDirectory(themeDir) || [];

                for (const sub of subDirs) {
                    const appsDir = GLib.build_filenamev([themeDir, sub, 'apps']);
                    if (!GLib.file_test(appsDir, GLib.FileTest.IS_DIR))
                        continue;
                    let size = -1;
                    const sizeMatch = /^(\d+)x\1$/.exec(sub);
                    if (sizeMatch)
                        size = parseInt(sizeMatch[1], 10);
                    for (const ext of extensions) {
                        const path = GLib.build_filenamev([appsDir, `${name}${ext}`]);
                        if (GLib.file_test(path, GLib.FileTest.EXISTS))
                            candidates.push([path, size]);
                    }
                }

                const flatApps = GLib.build_filenamev([themeDir, 'apps']);
                if (GLib.file_test(flatApps, GLib.FileTest.IS_DIR)) {
                    for (const ext of extensions) {
                        const path = GLib.build_filenamev([flatApps, `${name}${ext}`]);
                        if (GLib.file_test(path, GLib.FileTest.EXISTS))
                            candidates.push([path, -1]);
                    }
                }

                if (candidates.length > 0) {
                    const best = pickBestFile(candidates, 96);
                    if (best)
                        return Gio.File.new_for_path(best);
                }
            }
        }
    }

    return null;
}

function themeInherits(themeName) {
    const inherits = [];
    const bases = [
        GLib.build_filenamev([GLib.get_home_dir(), '.icons']),
        GLib.build_filenamev([GLib.get_home_dir(), '.local', 'share', 'icons']),
        '/usr/share/icons',
    ];
    for (const base of bases) {
        const indexFile = GLib.build_filenamev([base, themeName, 'index.theme']);
        if (!GLib.file_test(indexFile, GLib.FileTest.EXISTS))
            continue;
        const [, contents] = GLib.file_get_contents(indexFile);
        if (!contents)
            continue;
        const text = new TextDecoder().decode(contents);
        let inSection = false;
        for (const line of text.split('\n')) {
            const trimmed = line.trim();
            if (trimmed.startsWith('[')) {
                inSection = trimmed.toLowerCase() === '[icon theme]';
                continue;
            }
            if (!inSection)
                continue;
            const match = /^Inherits\s*=\s*(.+)$/i.exec(trimmed);
            if (match) {
                for (const part of match[1].split(','))
                    if (part.trim())
                        inherits.push(part.trim());
            }
        }
        break;
    }
    return inherits;
}

function listDirectory(path) {
    try {
        const dir = Gio.File.new_for_path(path);
        if (!dir.query_exists(null))
            return null;
        const enumerator = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
        const names = [];
        let info;
        while ((info = enumerator.next_file(null)) !== null)
            names.push(info.get_name());
        enumerator.close(null);
        return names;
    } catch (e) {
        return null;
    }
}

function pickBestFile(candidates, requestedSize) {
    let best = null;
    let bestScore = -Infinity;
    for (const [path, size] of candidates) {
        let score;
        if (size === -1)
            score = 100000;
        else if (size >= requestedSize)
            score = 50000 - (size - requestedSize);
        else
            score = size;
        if (score > bestScore) {
            bestScore = score;
            best = path;
        }
    }
    return best;
}

function currentPalette() {
    const count = Math.min(4, Math.max(2, parseInt(_settings.get_string('color-count'), 10) || 3));
    const parsed = parsePalette(_settings.get_string(`theme-${count}-colors`));
    if (parsed.length >= 2)
        return parsed.slice(0, Math.max(count, Math.min(parsed.length, 4)));
    return parsePalette(defaultPalette(count));
}

function defaultPalette(count) {
    if (count === 2)
        return '#ff5f6d,#ffc371';
    if (count === 4)
        return '#f857a6,#ff5858,#ffc371,#38b6ff';
    return '#f7b733,#fc4a1a,#4facfe';
}

function parsePalette(text) {
    const colors = [];
    for (const token of String(text || '').split(/[\s,;]+/)) {
        const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(token.trim());
        if (!match)
            continue;
        let hex = match[1];
        if (hex.length === 3)
            hex = hex.split('').map(c => c + c).join('');
        colors.push([
            parseInt(hex.slice(0, 2), 16),
            parseInt(hex.slice(2, 4), 16),
            parseInt(hex.slice(4, 6), 16),
        ]);
    }
    return colors;
}

function dominantColor(pixbuf) {
    const width = pixbuf.get_width();
    const height = pixbuf.get_height();
    const channels = pixbuf.get_n_channels();
    const rowstride = pixbuf.get_rowstride();
    const pixels = pixbuf.get_pixels();

    const BUCKETS = 24;
    const weights = new Float64Array(BUCKETS);
    const sums = new Float64Array(BUCKETS * 3);
    const counts = new Float64Array(BUCKETS);
    let grayWeight = 0;
    let grayR = 0;
    let grayG = 0;
    let grayB = 0;

    for (let y = 0; y < height; y++) {
        const row = y * rowstride;
        for (let x = 0; x < width; x++) {
            const i = row + x * channels;
            const alpha = channels === 4 ? pixels[i + 3] : 255;
            if (alpha < 128)
                continue;
            const r = pixels[i];
            const g = pixels[i + 1];
            const b = pixels[i + 2];
            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const value = max / 255;
            const sat = max === 0 ? 0 : (max - min) / max;
            const weight = sat * sat * value * (alpha / 255);

            if (sat < 0.16 || weight < 0.01) {
                grayWeight += 1;
                grayR += r;
                grayG += g;
                grayB += b;
                continue;
            }

            let hue;
            if (max === r)
                hue = ((g - b) / (max - min)) % 6;
            else if (max === g)
                hue = (b - r) / (max - min) + 2;
            else
                hue = (r - g) / (max - min) + 4;
            hue = (hue * 60 + 360) % 360;

            const bucket = Math.min(BUCKETS - 1, Math.floor(hue / 360 * BUCKETS));
            weights[bucket] += weight;
            sums[bucket * 3] += r;
            sums[bucket * 3 + 1] += g;
            sums[bucket * 3 + 2] += b;
            counts[bucket] += 1;
        }
    }

    let best = -1;
    let bestWeight = 0;
    let total = 0;
    for (let i = 0; i < BUCKETS; i++) {
        total += weights[i];
        if (weights[i] > bestWeight) {
            bestWeight = weights[i];
            best = i;
        }
    }

    if (best >= 0 && bestWeight > total * 0.08 && counts[best] > 0) {
        return [
            Math.round(sums[best * 3] / counts[best]),
            Math.round(sums[best * 3 + 1] / counts[best]),
            Math.round(sums[best * 3 + 2] / counts[best]),
        ];
    }

    if (grayWeight > 0) {
        return [
            Math.round(grayR / grayWeight),
            Math.round(grayG / grayWeight),
            Math.round(grayB / grayWeight),
        ];
    }

    return [128, 128, 128];
}

function nearestColor(palette, r, g, b) {
    let best = palette[0];
    let bestDist = Infinity;
    for (let i = 0; i < palette.length; i++) {
        const c = palette[i];
        const dr = r - c[0];
        const dg = g - c[1];
        const db = b - c[2];
        const dist = 0.30 * dr * dr + 0.59 * dg * dg + 0.11 * db * db;
        if (dist < bestDist) {
            bestDist = dist;
            best = c;
        }
    }
    return best;
}

function luminance(c) {
    return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
}

function rampColor(sortedPalette, t) {
    if (sortedPalette.length === 1)
        return sortedPalette[0];
    const pos = Math.min(sortedPalette.length - 1, Math.max(0, t)) * (sortedPalette.length - 1);
    const i = Math.min(sortedPalette.length - 2, Math.floor(pos));
    const f = pos - i;
    const a = sortedPalette[i];
    const b = sortedPalette[i + 1];
    return [
        a[0] + (b[0] - a[0]) * f,
        a[1] + (b[1] - a[1]) * f,
        a[2] + (b[2] - a[2]) * f,
    ];
}

function processPixbuf(pixbuf, palette, flat) {
    const width = pixbuf.get_width();
    const height = pixbuf.get_height();
    const channels = pixbuf.get_n_channels();
    const rowstride = pixbuf.get_rowstride();
    const src = pixbuf.get_pixels();

    const out = new Uint8Array(src.length);
    out.set(src);

    const flatPalette = palette.slice();
    const ramp = palette.slice().sort((a, b) => luminance(a) - luminance(b));

    for (let y = 0; y < height; y++) {
        const row = y * rowstride;
        for (let x = 0; x < width; x++) {
            const i = row + x * channels;
            if (channels === 4 && src[i + 3] === 0)
                continue;

            const r = src[i];
            const g = src[i + 1];
            const b = src[i + 2];

            if (flat) {
                const c = nearestColor(flatPalette, r, g, b);
                out[i] = c[0];
                out[i + 1] = c[1];
                out[i + 2] = c[2];
            } else {
                const max = Math.max(r, g, b);
                const min = Math.min(r, g, b);
                const t = max === 0 ? 0 : (0.5 * (max + min)) / 255;
                const c = rampColor(ramp, t);
                out[i] = Math.round(c[0]);
                out[i + 1] = Math.round(c[1]);
                out[i + 2] = Math.round(c[2]);
            }
        }
    }

    return GdkPixbuf.Pixbuf.new_from_bytes(
        GLib.Bytes.new(out),
        GdkPixbuf.Colorspace.RGB,
        channels === 4,
        8,
        width,
        height,
        rowstride
    );
}

function pixbufToIcon(pixbuf) {
    try {
        const stream = Gio.MemoryOutputStream.new_resizable();
        pixbuf.save_to_streamv(stream, 'png', [], [], null);
        const bytes = stream.steal_as_bytes();
        if (!bytes || bytes.get_size() === 0)
            return null;
        return Gio.BytesIcon.new(bytes);
    } catch (e) {
        try {
            const res = pixbuf.save_to_bufferv('png', [], []);
            let bytes = null;
            if (Array.isArray(res)) {
                for (const part of res) {
                    if (part instanceof GLib.Bytes) {
                        bytes = part;
                        break;
                    }
                    if (part instanceof Uint8Array)
                        bytes = GLib.Bytes.new(part);
                }
            } else if (res instanceof GLib.Bytes) {
                bytes = res;
            } else if (res instanceof Uint8Array) {
                bytes = GLib.Bytes.new(res);
            }
            if (!bytes || bytes.get_size() === 0)
                return null;
            return Gio.BytesIcon.new(bytes);
        } catch (e2) {
            return null;
        }
    }
}
