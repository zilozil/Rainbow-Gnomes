const { Gio, Gtk } = imports.gi;

const ExtensionUtils = imports.misc.extensionUtils;

function init() {
}

function buildPrefsWidget() {
    const settings = ExtensionUtils.getSettings();

    const page = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 18,
        margin_top: 18,
        margin_bottom: 18,
        margin_start: 18,
        margin_end: 18,
    });

    const header = new Gtk.Label({
        halign: Gtk.Align.START,
        use_markup: true,
        label: '<b><big>Rainbow Gnomes</big></b>\n' +
            '<span size="small">Every app icon on the dash is recolored with the palette ' +
            'closest to its dominant color. Gradients are flattened into solid theme colors.</span>',
    });
    page.append(header);

    page.append(buildCountRow(settings));
    page.append(buildPaletteRow(settings, 2, '2-color palette'));
    page.append(buildPaletteRow(settings, 3, '3-color palette'));
    page.append(buildPaletteRow(settings, 4, '4-color palette'));
    page.append(buildGradientsRow(settings));

    const hint = new Gtk.Label({
        halign: Gtk.Align.START,
        use_markup: true,
        wrap: true,
        xalign: 0,
        label: '<span size="small">Colors are comma-separated hex values, e.g. ' +
            '<tt>#ff5f6d, #ffc371</tt>. At least two valid colors are required; ' +
            'extra colors beyond the selected count are ignored.</span>',
    });
    page.append(hint);

    return page;
}

function buildCountRow(settings) {
    const box = new Gtk.Box({
        orientation: Gtk.Orientation.HORIZONTAL,
        spacing: 12,
    });

    const label = new Gtk.Label({
        halign: Gtk.Align.START,
        hexpand: true,
        label: 'Colors per theme',
    });
    box.append(label);

    const combo = new Gtk.ComboBoxText();
    for (const n of ['2', '3', '4'])
        combo.append(n, n);
    combo.active_id = settings.get_string('color-count');
    combo.connect('changed', () => {
        if (combo.active_id)
            settings.set_string('color-count', combo.active_id);
    });
    box.append(combo);

    return box;
}

function buildPaletteRow(settings, count, title) {
    const box = new Gtk.Box({
        orientation: Gtk.Orientation.HORIZONTAL,
        spacing: 12,
    });

    const label = new Gtk.Label({
        halign: Gtk.Align.START,
        hexpand: true,
        label: title,
    });
    box.append(label);

    const key = `theme-${count}-colors`;
    const entry = new Gtk.Entry({
        width_chars: 32,
        text: settings.get_string(key),
        placeholder_text: '#ff5f6d, #ffc371',
    });
    entry.connect('changed', () => settings.set_string(key, entry.get_text()));
    box.append(entry);

    return box;
}

function buildGradientsRow(settings) {
    const box = new Gtk.Box({
        orientation: Gtk.Orientation.HORIZONTAL,
        spacing: 12,
    });

    const label = new Gtk.Label({
        halign: Gtk.Align.START,
        hexpand: true,
        label: 'Remove gradients\n<span size="small">Off: smooth luminance ramp across the palette</span>',
    });
    box.append(label);

    const sw = new Gtk.Switch({
        valign: Gtk.Align.CENTER,
        active: settings.get_boolean('remove-gradients'),
    });
    settings.bind('remove-gradients', sw, 'active', Gio.SettingsBindFlags.DEFAULT);
    box.append(sw);

    return box;
}
