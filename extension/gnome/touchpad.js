// SPDX-License-Identifier: GPL-2.0-or-later
//
// Trackpad Gestures – touchpad swipes with a chosen number of fingers (GNOME adapter).
//
// FingerSwipe turns Clutter touchpad events into begin / update / end signals with the
// same signature as GNOME's own touchpad gesture inside SwipeTracker, so it can replace
// that one (gnome/shellTrackers.js) or drive a value directly (gnome/adjust.js).
// The recognition itself is core/gestures.js (SwipeRecognizer).

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {HORIZONTAL, SWIPE_DISTANCE, SwipeRecognizer, VERTICAL} from '../core/gestures.js';

const PHASES = {
    [Clutter.TouchpadGesturePhase.BEGIN]: 'begin',
    [Clutter.TouchpadGesturePhase.UPDATE]: 'update',
    [Clutter.TouchpadGesturePhase.END]: 'end',
    [Clutter.TouchpadGesturePhase.CANCEL]: 'cancel',
};

export const toOrientation = clutter => (clutter === Clutter.Orientation.VERTICAL ? VERTICAL : HORIZONTAL);
export const toClutter = orientation => (orientation === VERTICAL ? Clutter.Orientation.VERTICAL : Clutter.Orientation.HORIZONTAL);

export const FingerSwipe = GObject.registerClass({
    Properties: {
        'enabled': GObject.ParamSpec.boolean('enabled', null, null, GObject.ParamFlags.READWRITE, true),
        'orientation': GObject.ParamSpec.enum('orientation', null, null, GObject.ParamFlags.READWRITE,
            Clutter.Orientation, Clutter.Orientation.HORIZONTAL),
    },
    Signals: {
        'begin': {param_types: [GObject.TYPE_UINT, GObject.TYPE_DOUBLE, GObject.TYPE_DOUBLE]},
        'update': {param_types: [GObject.TYPE_UINT, GObject.TYPE_DOUBLE, GObject.TYPE_DOUBLE]},
        'end': {param_types: [GObject.TYPE_UINT, GObject.TYPE_DOUBLE]},
    },
}, class FingerSwipe extends GObject.Object {
    /**
     * @param {object} params
     * @param {Clutter.Actor} params.actor        where to listen (as GNOME's gesture did)
     * @param {string} params.signal              'event::touchpad', or 'captured-event::touchpad'
     *                                            to see swipes before GNOME's trackers
     * @param {number[]} params.fingers           finger counts to react to ([] = none)
     * @param {number} params.allowedModes        Shell.ActionMode flags
     * @param {Clutter.Orientation} params.orientation
     * @param {(along: number) => number} [params.toDelta]  delta reported in 'update'
     * @param {() => boolean} [params.allow]      checked when a swipe starts
     */
    constructor({actor, signal, fingers, allowedModes, orientation, toDelta = a => a, allow = () => true}) {
        super();
        this.orientation = orientation;
        this._fingers = fingers;
        this._allowedModes = allowedModes;
        this._toDelta = toDelta;
        this._allow = allow;
        this._active = false;
        this._recognizer = new SwipeRecognizer({fingers, orientation: toOrientation(orientation)});
        this.connect('notify::orientation', () => {
            this._recognizer = new SwipeRecognizer({fingers: this._fingers, orientation: toOrientation(this.orientation)});
        });
        this._actor = actor;
        actor.connectObject(signal, (_actor, event) => this._onEvent(event), this);
    }

    _onEvent(event) {
        if (event.type() !== Clutter.EventType.TOUCHPAD_SWIPE)
            return Clutter.EVENT_PROPAGATE;
        const phase = PHASES[event.get_gesture_phase()];
        if (phase === 'begin')
            this._active = this.enabled && (this._allowedModes & Main.actionMode) !== 0 && this._allow();
        if (!this._active)
            return Clutter.EVENT_PROPAGATE;

        const [dx, dy] = event.get_gesture_motion_delta_unaccelerated();
        const result = this._recognizer.feed({phase, fingers: event.get_touchpad_gesture_finger_count(), dx, dy});
        const time = event.get_time();
        const distance = SWIPE_DISTANCE[this._recognizer.orientation];
        if (result.emit === 'begin') {
            const [x, y] = event.get_coords();
            this.emit('begin', time, x, y);
        }
        if (result.emit === 'begin' || result.emit === 'update')
            this.emit('update', time, this._toDelta(result.along), distance);
        else if (result.emit === 'end')
            this.emit('end', time, distance);
        return result.claim ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE;
    }

    destroy() {
        this._actor?.disconnectObject(this);
        this._actor = null;
    }
});
