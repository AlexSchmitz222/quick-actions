// SPDX-License-Identifier: GPL-2.0-or-later
//
// Quick Actions – GNOME's own keyboard shortcuts (GNOME adapter, also used by the preferences).
//
// GNOME keeps its shortcuts in a few settings schemas. A combination can only be grabbed once,
// so when a shortcut of Quick Actions uses one of GNOME's, it is taken over: removed from
// GNOME's setting while Quick Actions is on, remembered in `freed-bindings`, and put back
// when the shortcut changes or the extension is turned off (core/shortcuts.js).

import Gio from 'gi://Gio';

import {findConflicts, freedEntry, normalizeAccel, parseFreed, withAccels, withoutAccels} from '../core/shortcuts.js';

/** GNOME's schemas with shortcuts (lists of accelerators). */
export const GNOME_SCHEMAS = [
    'org.gnome.shell.keybindings',
    'org.gnome.desktop.wm.keybindings',
    'org.gnome.mutter.keybindings',
    'org.gnome.mutter.wayland.keybindings',
    'org.gnome.settings-daemon.plugins.media-keys',
];

const NOT_SHORTCUTS = new Set(['custom-keybindings']);

function lookup(schemaId) {
    return Gio.SettingsSchemaSource.get_default()?.lookup(schemaId, true) ?? null;
}

/** All of GNOME's shortcuts: [{schema, key, accels, summary}] (summary: GNOME's description). */
export function gnomeBindings() {
    const result = [];
    for (const schemaId of GNOME_SCHEMAS) {
        const schema = lookup(schemaId);
        if (!schema)
            continue;
        const settings = new Gio.Settings({settings_schema: schema});
        for (const key of schema.list_keys()) {
            const info = schema.get_key(key);
            if (NOT_SHORTCUTS.has(key) || info.get_value_type().dup_string() !== 'as')
                continue;
            result.push({schema: schemaId, key, accels: settings.get_strv(key), summary: info.get_summary() || key});
        }
    }
    return result;
}

/** GNOME's description of one of its shortcuts, e.g. 'Show the screenshot UI'. */
export function bindingSummary(schemaId, key) {
    const schema = lookup(schemaId);
    return schema?.has_key(key) ? schema.get_key(key).get_summary() || key : key;
}

/** GNOME's shortcuts Quick Actions has taken over: [{schema, key, accel}]. */
export const takenOver = settings => settings.get_strv('freed-bindings').map(parseFreed).filter(Boolean);

/** Takes GNOME's shortcuts over and puts them back (GNOME Shell side). */
export class TakenOver {
    constructor(settings) {
        this._settings = settings;
        this._gnome = new Map();    // schema id → Gio.Settings
    }

    _gnomeSettings(schemaId) {
        if (!this._gnome.has(schemaId))
            this._gnome.set(schemaId, lookup(schemaId) ? new Gio.Settings({schema_id: schemaId}) : null);
        return this._gnome.get(schemaId);
    }

    _change(entries, change) {
        const byKey = new Map();
        for (const e of entries) {
            const id = `${e.schema}|${e.key}`;
            byKey.set(id, [...byKey.get(id) ?? [], e.accel]);
        }
        for (const [id, accels] of byKey) {
            const [schemaId, key] = id.split('|');
            const gnome = this._gnomeSettings(schemaId);
            if (!gnome?.settings_schema.has_key(key))
                continue;
            const current = gnome.get_strv(key);
            const next = change(current, accels);
            if (JSON.stringify(next) === JSON.stringify(current))
                continue;
            // Back to GNOME's default: remove our value instead of writing the default
            // as a customised one (Settings would show it as changed)
            if (JSON.stringify(next) === JSON.stringify(gnome.get_default_value(key).deepUnpack()))
                gnome.reset(key);
            else
                gnome.set_strv(key, next);
        }
    }

    /** Takes over what `accels` need and puts back what they no longer need. */
    update(accels) {
        const wanted = new Set(accels.map(normalizeAccel));
        const keep = [], restore = [];
        for (const entry of takenOver(this._settings))
            (wanted.has(normalizeAccel(entry.accel)) ? keep : restore).push(entry);
        this._change(restore, withAccels);

        const conflicts = findConflicts(accels, gnomeBindings());
        this._change(conflicts, withoutAccels);
        const known = new Set(keep.map(freedEntry));
        for (const c of conflicts) {
            if (!known.has(freedEntry(c)))
                keep.push(c);
        }
        this._settings.set_strv('freed-bindings', keep.map(freedEntry));
        return conflicts.length > 0;
    }

    /** Puts every taken-over shortcut back to GNOME. */
    restoreAll() {
        this._change(takenOver(this._settings), withAccels);
        this._settings.set_strv('freed-bindings', []);
    }
}
