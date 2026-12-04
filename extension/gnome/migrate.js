// SPDX-License-Identifier: GPL-2.0-or-later
//
// Trackpad Gestures – one-time import of the settings of Touchpad Gesture Customization
// (GNOME adapter; the mapping is core/actions.js).

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {OLD_SPEED_KEYS, importOldSettings, importSpeed} from '../core/actions.js';

export const OLD_UUID = 'touchpad-gesture-customization@coooolapps.com';
const OLD_SCHEMA = 'org.gnome.shell.extensions.touchpad-gesture-customization';

/** The old extension's settings, or null when it is not installed. */
function oldSettings() {
    const dirs = [GLib.get_user_data_dir(), ...GLib.get_system_data_dirs()]
        .map(d => GLib.build_filenamev([d, 'gnome-shell', 'extensions', OLD_UUID, 'schemas']));
    for (const dir of dirs) {
        if (!GLib.file_test(dir, GLib.FileTest.IS_DIR))
            continue;
        try {
            const source = Gio.SettingsSchemaSource.new_from_directory(dir, Gio.SettingsSchemaSource.get_default(), false);
            const schema = source.lookup(OLD_SCHEMA, false);
            if (schema)
                return new Gio.Settings({settings_schema: schema});
        } catch (e) {
            console.warn(`[trackpad-gestures] cannot read ${dir}: ${e.message}`);
        }
    }
    return null;
}

/** Takes over the old gestures once (setting imported-old-settings). */
export function importOnce(settings) {
    if (settings.get_boolean('imported-old-settings'))
        return;
    settings.set_boolean('imported-old-settings', true);
    const old = oldSettings();
    if (!old)
        return;
    const schema = old.settings_schema;
    const read = key => (schema.has_key(key) ? old.get_string(key) : null);
    const {settings: values, skipped} = importOldSettings(read);
    for (const [key, action] of Object.entries(values))
        settings.set_string(key, action);
    const speed = importSpeed(OLD_SPEED_KEYS.filter(k => schema.has_key(k)).map(k => old.get_double(k)));
    if (speed !== null)
        settings.set_double('adjust-speed', speed);
    console.log(`[trackpad-gestures] took over the gestures of Touchpad Gesture Customization: ${JSON.stringify(values)}` +
        (skipped.length ? `; no equivalent for ${skipped.map(s => `${s.key}=${s.value}`).join(', ')}` : ''));
}

/** Whether Touchpad Gesture Customization is switched on as well (both would react). */
export function oldExtensionEnabled() {
    if (!Gio.SettingsSchemaSource.get_default()?.lookup('org.gnome.shell', true))
        return false;
    return new Gio.Settings({schema_id: 'org.gnome.shell'}).get_strv('enabled-extensions').includes(OLD_UUID);
}
