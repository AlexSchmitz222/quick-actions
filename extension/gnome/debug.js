// SPDX-License-Identifier: GPL-2.0-or-later
//
// Quick Actions – development only (tools/devshell.sh): presses a key combination on a
// virtual keyboard, so shortcuts can be tried in a nested shell without typing.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const MODIFIER_KEYS = {
    Shift: 'Shift_L', Control: 'Control_L', Ctrl: 'Control_L', Primary: 'Control_L',
    Alt: 'Alt_L', Super: 'Super_L',
};

/** Presses e.g. '<Shift><Super>s' and logs whether the screenshot UI or the overview is open afterwards. */
export function pressAccel(accel) {
    const mods = [...accel.matchAll(/<([^>]+)>/g)].map(m => Clutter[`KEY_${MODIFIER_KEYS[m[1]]}`]);
    const key = Clutter[`KEY_${accel.replace(/<[^>]+>/g, '')}`];
    if (key === undefined || mods.includes(undefined)) {
        console.warn(`[quick-actions] debug: cannot press ${accel}`);
        return;
    }
    const seat = Clutter.get_default_backend().get_default_seat();
    const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const time = () => GLib.get_monotonic_time();
    const send = (keyval, state) => keyboard.notify_keyval(time(), keyval, state);
    mods.forEach(m => send(m, Clutter.KeyState.PRESSED));
    send(key, Clutter.KeyState.PRESSED);
    send(key, Clutter.KeyState.RELEASED);
    mods.reverse().forEach(m => send(m, Clutter.KeyState.RELEASED));
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
        console.log(`[quick-actions] debug: pressed ${accel}, screenshot UI open: ${Main.screenshotUI.visible}, overview open: ${Main.overview.visible}`);
        return GLib.SOURCE_REMOVE;
    });
}
