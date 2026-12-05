// SPDX-License-Identifier: GPL-2.0-or-later
//
// Builds the preferences window without showing it and checks the rows for taps and holds:
// one per slot, the assigned action as subtitle, and the clear button. Run via
// tools/build.sh test, or:
//   GSETTINGS_BACKEND=memory GSETTINGS_SCHEMA_DIR=extension/schemas gjs -m tests/gnome/touch_rows.js
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import System from 'system';

import {buildPreferences} from '../../extension/gnome/prefsUi.js';

const path = GLib.build_filenamev([GLib.get_current_dir(), 'extension']);
const [, bytes] = GLib.file_get_contents(GLib.build_filenamev([path, 'metadata.json']));
const metadata = JSON.parse(new TextDecoder().decode(bytes));
const ext = {path, metadata, gettext: s => s, ngettext: (s, p, n) => n === 1 ? s : p};

Adw.init();
const settings = new Gio.Settings({schema_id: metadata['settings-schema']});
settings.set_string('language', '');
settings.set_string('tap-3', 'overview');
settings.set_string('hold-4', 'command:true');

const window = new Adw.PreferencesWindow();
buildPreferences(window, settings, ext);

const rows = new Map();
const walk = w => {
    for (let c = w.get_first_child(); c; c = c.get_next_sibling()) {
        if (c instanceof Adw.ActionRow && /^(Tap with|Hold) (three|four) fingers?$/.test(c.title))
            rows.set(c.title, c);
        walk(c);
    }
};
walk(window);

const fail = message => {
    printerr(`FAIL: ${message}`);
    System.exit(1);
};

const expected = {
    'Tap with three fingers': 'Overview',
    'Hold three fingers': 'Nothing',
    'Tap with four fingers': 'Nothing',
    'Hold four fingers': 'Run true',
};
for (const [title, subtitle] of Object.entries(expected)) {
    const row = rows.get(title);
    if (!row)
        fail(`no row "${title}"`);
    if (row.subtitle !== subtitle)
        fail(`"${title}": subtitle "${row.subtitle}", expected "${subtitle}"`);
}

// the clear button of a set slot empties it, and the row follows
const findClear = w => {
    for (let c = w.get_first_child(); c; c = c.get_next_sibling()) {
        if (c instanceof Gtk.Button && c.icon_name === 'quick-actions-edit-clear-symbolic')
            return c;
        const found = findClear(c);
        if (found)
            return found;
    }
    return null;
};
const clear = findClear(rows.get('Tap with three fingers'));
if (!clear?.visible)
    fail('no visible clear button for a set slot');
clear.emit('clicked');
if (settings.get_string('tap-3') !== '' || rows.get('Tap with three fingers').subtitle !== 'Nothing')
    fail('clearing did not empty the slot');
if (clear.visible)
    fail('clear button still visible for an empty slot');

print(`OK: ${[...rows.keys()].join('|')}`);
