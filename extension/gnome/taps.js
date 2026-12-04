// SPDX-License-Identifier: GPL-2.0-or-later
//
// Quick Actions – taps and holds with three or four fingers (GNOME adapter).
//
// Listens to Clutter's touchpad hold gesture (libinput) on the stage and lets
// core/taps.js decide; the action runs like a keyboard shortcut (gnome/shortcuts.js).
// The events are only watched, never consumed.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {HOLD_MS, TouchRecognizer, touchKinds} from '../core/taps.js';

const MODES = Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW;

export class TouchGestures {
    /** run(value): runs a stored action (Shortcuts.run). */
    constructor(run) {
        this._run = run;
        this._slots = [];
        this._recognizer = new TouchRecognizer();
        this._timerId = 0;
        global.stage.connectObject('captured-event::touchpad', (_stage, event) => {
            if (event.type() === Clutter.EventType.TOUCHPAD_HOLD)
                this._onHold(event);
            return Clutter.EVENT_PROPAGATE;
        }, this);
    }

    /** slots: assigned slots (core/taps.js readTouchSlots). */
    apply(slots) {
        this._stopTimer();
        this._slots = slots;
        this._recognizer = new TouchRecognizer(touchKinds(slots));
    }

    _onHold(event) {
        const phase = event.get_gesture_phase();
        const time = event.get_time();
        if (phase === Clutter.TouchpadGesturePhase.BEGIN) {
            this._stopTimer();
            if ((Main.actionMode & MODES) === 0)
                return;
            const fingers = event.get_touchpad_gesture_finger_count();
            if (this._recognizer.begin(fingers, time)) {
                this._timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, HOLD_MS, () => {
                    this._timerId = 0;
                    this._fire(fingers, this._recognizer.timeout());
                    return GLib.SOURCE_REMOVE;
                });
            }
        } else if (phase === Clutter.TouchpadGesturePhase.END || phase === Clutter.TouchpadGesturePhase.CANCEL) {
            this._stopTimer();
            const fingers = this._recognizer.fingers;
            this._fire(fingers, this._recognizer.end(time, phase === Clutter.TouchpadGesturePhase.CANCEL));
        }
    }

    _fire(fingers, kind) {
        const slot = kind && this._slots.find(s => s.fingers === fingers && s.kind === kind);
        if (slot)
            this._run(slot.action);
    }

    /** Development hook: runs the action of a slot ('tap-3', …) as if it was recognized. */
    simulate(key) {
        const slot = this._slots.find(s => s.key === key);
        if (slot)
            this._run(slot.action);
        else
            console.warn(`[quick-actions] ${key}: nothing assigned`);
    }

    _stopTimer() {
        if (this._timerId)
            GLib.Source.remove(this._timerId);
        this._timerId = 0;
    }

    destroy() {
        this._stopTimer();
        global.stage.disconnectObject(this);
    }
}
