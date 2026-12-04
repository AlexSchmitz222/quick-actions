// SPDX-License-Identifier: GPL-2.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';

import {
    SHORTCUT_ACTION, findConflicts, freedEntry, normalizeAccel, parseFreed, parseShortcutAction,
    readShortcuts, shortcutChoices, stepValue, withAccels, withoutAccels,
} from '../extension/core/shortcuts.js';

test('normalizeAccel: order, spelling and case of modifiers and letters', () => {
    assert.equal(normalizeAccel('<Super><Shift>S'), '<Shift><Super>s');
    assert.equal(normalizeAccel('<Shift><Super>s'), '<Shift><Super>s');
    assert.equal(normalizeAccel('<Primary><Mod1>t'), '<Control><Alt>t');
    assert.equal(normalizeAccel('<Ctrl>Print'), '<Control>Print');
    assert.equal(normalizeAccel('Print'), 'Print');
    assert.equal(normalizeAccel('<Super>'), null);
    assert.equal(normalizeAccel('<Banana>x'), null);
    assert.equal(normalizeAccel(''), null);
    assert.equal(normalizeAccel(null), null);
});

test('parseShortcutAction: built-in, app, command, provider, nonsense', () => {
    assert.deepEqual(parseShortcutAction('screenshot-ui'), {type: 'builtin', id: SHORTCUT_ACTION.SCREENSHOT_UI});
    assert.deepEqual(parseShortcutAction('app:org.gnome.Nautilus.desktop'),
        {type: 'app', appId: 'org.gnome.Nautilus.desktop'});
    assert.deepEqual(parseShortcutAction('command: kitty --single-instance '), {type: 'command', command: 'kitty --single-instance'});
    assert.deepEqual(parseShortcutAction('HomeBar/scene.evening'), {type: 'provider', provider: 'HomeBar', id: 'scene.evening'});
    assert.equal(parseShortcutAction('app:'), null);
    assert.equal(parseShortcutAction('command:   '), null);
    assert.equal(parseShortcutAction('unknown'), null);
    assert.equal(parseShortcutAction(''), null);
});

test('readShortcuts drops malformed entries and repeated combinations', () => {
    assert.deepEqual(readShortcuts([
        ['<Shift><Super>s', 'screenshot-ui'],
        ['<Super><Shift>S', 'lock'],           // same combination: the first one wins
        ['<Super>', 'lock'],                   // no key
        ['<Super>l', 'nonsense'],              // unknown action
        ['Print'],
        'garbage',
        ['<Super>e', 'app:org.gnome.Nautilus.desktop'],
    ]), [
        {accel: '<Shift><Super>s', action: 'screenshot-ui'},
        {accel: '<Super>e', action: 'app:org.gnome.Nautilus.desktop'},
    ]);
    assert.deepEqual(readShortcuts(null), []);
});

test('shortcutChoices: activate actions, steps of adjust actions except volume', () => {
    const providers = new Map([
        ['MediaDeck', [{id: 'volume', kind: 'adjust', label: 'Volume'}, {id: 'play-pause', kind: 'activate', label: 'Play or pause'}]],
        ['HomeBar', [{id: 'run:scene.evening', kind: 'activate', label: 'Evening'},
            {id: 'room-brightness:living', kind: 'adjust', label: 'Brightness in Living room'}]],
    ]);
    assert.deepEqual(shortcutChoices(providers), [
        {value: 'MediaDeck/play-pause', label: 'Play or pause', provider: 'MediaDeck'},
        {value: 'HomeBar/run:scene.evening', label: 'Evening', provider: 'HomeBar'},
        {value: 'HomeBar/room-brightness:living@+10', label: 'Brightness in Living room: up', provider: 'HomeBar'},
        {value: 'HomeBar/room-brightness:living@-10', label: 'Brightness in Living room: down', provider: 'HomeBar'},
    ]);
});

test('parseShortcutAction: steps of adjust actions', () => {
    assert.deepEqual(parseShortcutAction('HomeBar/room-brightness:living@-10'),
        {type: 'provider-step', provider: 'HomeBar', id: 'room-brightness:living', percent: -10});
    assert.deepEqual(parseShortcutAction('HomeBar/odd@id'), {type: 'provider', provider: 'HomeBar', id: 'odd@id'});
    assert.equal(stepValue('HomeBar', 'brightness:light.sofa', 10), 'HomeBar/brightness:light.sofa@+10');
});

test('findConflicts finds GNOME shortcuts with the same combination', () => {
    const bindings = [
        {schema: 'org.gnome.shell.keybindings', key: 'show-screenshot-ui', accels: ['Print']},
        {schema: 'org.gnome.desktop.wm.keybindings', key: 'switch-input-source', accels: ['<Super>space', 'XF86Keyboard']},
        {schema: 'org.gnome.desktop.wm.keybindings', key: 'minimize', accels: ['<Super>h']},
    ];
    assert.deepEqual(findConflicts(['Print', '<Super>Space', '<Shift><Super>s'], bindings), [
        {schema: 'org.gnome.shell.keybindings', key: 'show-screenshot-ui', accel: 'Print'},
    ]);
    assert.deepEqual(findConflicts(['<super>h'], bindings),
        [{schema: 'org.gnome.desktop.wm.keybindings', key: 'minimize', accel: '<Super>h'}]);
});

test('taken-over GNOME shortcuts round-trip and can be removed and put back', () => {
    const entry = {schema: 'org.gnome.shell.keybindings', key: 'show-screenshot-ui', accel: 'Print'};
    assert.deepEqual(parseFreed(freedEntry(entry)), entry);
    assert.equal(parseFreed('a|b'), null);
    assert.equal(parseFreed('a||c'), null);

    const without = withoutAccels(['Print', '<Super><Shift>S'], ['print', '<Shift><Super>s']);
    assert.deepEqual(without, ['Print']);   // 'print' is not the Print key's name
    assert.deepEqual(withoutAccels(['Print', '<Alt>Print'], ['Print']), ['<Alt>Print']);
    assert.deepEqual(withAccels(['<Alt>Print'], ['Print', 'Print']), ['<Alt>Print', 'Print']);
    assert.deepEqual(withAccels(['Print'], ['Print']), ['Print']);
});
