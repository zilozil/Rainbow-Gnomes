// Rainbow Gnomes preferences - ESM/Adw variant for GNOME Shell 45+
// SPDX-License-Identifier: GPL-3.0-or-later

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class RainbowGnomesPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage({
            title: 'Rainbow Gnomes',
            icon_name: 'applications-graphics-symbolic',
        });
        window.add(page);

        const general = new Adw.PreferencesGroup({
            title: 'Theme',
            description: 'Every app icon on the dash is recolored with the palette colors ' +
                'closest to its dominant color. Gradients are flattened into solid colors.',
        });
        page.add(general);

        const countRow = new Adw.ComboRow({
            title: 'Colors per theme',
            subtitle: 'Use a 2, 3 or 4 color theme',
            model: Gtk.StringList.new(['2', '3', '4']),
        });
        countRow.selected = Math.min(2, Math.max(0,
            (parseInt(settings.get_string('color-count'), 10) || 3) - 2));
        countRow.connect('notify::selected', () => {
            settings.set_string('color-count', String(countRow.selected + 2));
        });
        general.add(countRow);

        const gradientRow = new Adw.SwitchRow({
            title: 'Remove gradients',
            subtitle: 'Off: smooth luminance ramp across the palette',
            active: settings.get_boolean('remove-gradients'),
        });
        settings.bind('remove-gradients', gradientRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        general.add(gradientRow);

        const palettes = new Adw.PreferencesGroup({
            title: 'Palettes',
            description: 'Comma-separated hex colors, e.g. #ff5f6d, #ffc371. ' +
                'At least two valid colors are required.',
        });
        page.add(palettes);

        palettes.add(this._paletteRow(settings, 2, '2-color palette'));
        palettes.add(this._paletteRow(settings, 3, '3-color palette'));
        palettes.add(this._paletteRow(settings, 4, '4-color palette'));
    }

    _paletteRow(settings, count, title) {
        const key = `theme-${count}-colors`;
        const row = new Adw.EntryRow({
            title,
            text: settings.get_string(key),
        });
        row.connect('changed', () => settings.set_string(key, row.text));
        return row;
    }
}
