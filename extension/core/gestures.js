// SPDX-License-Identifier: GPL-2.0-or-later
//
// Trackpad Gestures – which gesture does what, and how a swipe is recognized
// (desktop-independent, tested with node).
//
// A gesture slot is a finger count plus an orientation (e.g. 4 fingers, vertical). Each slot
// is assigned one action: a built-in one (ACTION) or one offered by another extension
// through the Actions1 D-Bus interface (see core/actions.js).

import {N_} from './i18n.js';

export const HORIZONTAL = 'horizontal';
export const VERTICAL = 'vertical';

/** Finger counts that can be assigned (libinput reports swipes with 3 and 4 fingers). */
export const FINGERS = [3, 4];

/** The gesture slots, in the order of the settings; key = settings key. */
export const SLOTS = FINGERS.flatMap(fingers => [HORIZONTAL, VERTICAL].map(orientation => ({
    fingers,
    orientation,
    key: `swipe-${fingers}-${orientation}`,
})));

export const ACTION = Object.freeze({
    NONE: 'none',
    WORKSPACES: 'workspaces',
    OVERVIEW: 'overview',
    VOLUME: 'volume',
    BRIGHTNESS: 'brightness',
});

/**
 * Built-in actions. `orientations`: where they can be used – workspaces follow GNOME's
 * horizontal workspace row, the overview opens upwards. `adjust`: changes a value along
 * the swipe (instead of driving one of GNOME's own animations).
 */
export const BUILTIN_ACTIONS = [
    {id: ACTION.NONE, label: N_('Nothing'), orientations: [HORIZONTAL, VERTICAL], adjust: false},
    {id: ACTION.WORKSPACES, label: N_('Workspaces'), orientations: [HORIZONTAL], adjust: false},
    {id: ACTION.OVERVIEW, label: N_('Overview'), orientations: [VERTICAL], adjust: false},
    {id: ACTION.VOLUME, label: N_('Volume'), orientations: [HORIZONTAL, VERTICAL], adjust: true},
    {id: ACTION.BRIGHTNESS, label: N_('Screen brightness'), orientations: [HORIZONTAL, VERTICAL], adjust: true},
];

const builtin = id => BUILTIN_ACTIONS.find(a => a.id === id);

/** Whether `id` (built-in or provider action) may be assigned to a slot of `orientation`. */
export function allowedIn(id, orientation) {
    const action = builtin(id);
    return action ? action.orientations.includes(orientation) : true;   // provider actions: both
}

/**
 * Reads the assignment of every slot: [{fingers, orientation, key, action}].
 * `read(key)` returns the stored action id; ids that do not fit the slot count as NONE.
 */
export function readAssignments(read) {
    return SLOTS.map(slot => {
        const action = read(slot.key) || ACTION.NONE;
        return {...slot, action: allowedIn(action, slot.orientation) ? action : ACTION.NONE};
    });
}

/** Finger counts that drive GNOME's own animation for `action` (workspaces or overview). */
export const fingersFor = (assignments, action) =>
    assignments.filter(a => a.action === action).map(a => a.fingers);

/** Slots whose action changes a value (built-in adjust actions and provider actions). */
export const adjustSlots = assignments =>
    assignments.filter(a => a.action !== ACTION.NONE && !(builtin(a.action) && !builtin(a.action).adjust));

// ---- swipe recognition ----

/** Movement in touchpad units before a swipe counts and its direction is decided (as GNOME). */
export const DRAG_THRESHOLD = 16;

/** Touchpad units of a full swipe (GNOME's TOUCHPAD_BASE_WIDTH / _HEIGHT). */
export const SWIPE_DISTANCE = {[HORIZONTAL]: 400, [VERTICAL]: 300};

const State = Object.freeze({NONE: 0, PENDING: 1, HANDLING: 2, IGNORED: 3});

/**
 * Recognizes swipes of some finger counts in one orientation, like GNOME's own touchpad
 * gesture, but with a free choice of fingers. Feed it every touchpad swipe event:
 *   feed({phase: 'begin'|'update'|'end'|'cancel', fingers, dx, dy})
 * returns {emit, along, claim}: `emit` is 'begin', 'update', 'end' or null; `along` the
 * movement along the orientation in raw touchpad coordinates (right/down positive);
 * `claim` whether the event belongs to this swipe (and should not reach others).
 */
export class SwipeRecognizer {
    constructor({fingers, orientation, threshold = DRAG_THRESHOLD}) {
        this.fingers = fingers;
        this.orientation = orientation;
        this._threshold = threshold;
        this._state = State.NONE;
        this._cx = this._cy = 0;
    }

    get handling() {
        return this._state === State.HANDLING;
    }

    /** Stops an ongoing swipe without an end event (e.g. when the action is disabled). */
    reset() {
        this._state = State.NONE;
    }

    feed({phase, fingers, dx = 0, dy = 0}) {
        const pass = {emit: null, along: 0, claim: false};
        if (phase === 'begin')
            this._state = State.NONE;
        if (this._state === State.IGNORED)
            return pass;
        if (!this.fingers.includes(fingers)) {
            this._state = State.IGNORED;
            return pass;
        }
        if (this._state === State.NONE) {
            if (phase === 'end' || phase === 'cancel' || (dx === 0 && dy === 0))
                return pass;
            this._cx = this._cy = 0;
            this._state = State.PENDING;
        }

        let emit = null;
        if (this._state === State.PENDING) {
            if (phase === 'end' || phase === 'cancel') {
                this._state = State.NONE;
                return pass;
            }
            this._cx += dx;
            this._cy += dy;
            if (Math.hypot(this._cx, this._cy) < this._threshold)
                return pass;
            const direction = Math.abs(this._cx) > Math.abs(this._cy) ? HORIZONTAL : VERTICAL;
            if (direction !== this.orientation) {
                this._state = State.IGNORED;
                return pass;
            }
            this._state = State.HANDLING;
            emit = 'begin';
        }

        const along = this.orientation === HORIZONTAL ? dx : dy;
        if (phase === 'end' || phase === 'cancel') {
            this._state = State.NONE;
            return {emit: 'end', along: 0, claim: true};
        }
        return {emit: emit ?? 'update', along, claim: true};
    }
}

/**
 * Delta for GNOME's SwipeTracker (overview, workspaces): raw movement, reversed with
 * natural scrolling – exactly as GNOME's own touchpad gesture reports it.
 */
export const trackerDelta = (along, naturalScroll) => (naturalScroll ? -along : along);

/**
 * Change of an adjusted value (0..1 range) for a movement: up and right make it larger,
 * a full swipe (SWIPE_DISTANCE) covers the whole range at speed 1.
 */
export function adjustDelta(along, orientation, {speed = 1, invert = false} = {}) {
    const physical = orientation === VERTICAL ? -along : along;    // touchpad y grows downwards
    return (invert ? -physical : physical) * speed / SWIPE_DISTANCE[orientation];
}

/** Value after a change, kept within [min, max]. */
export const clampValue = (value, delta, min = 0, max = 1) => Math.min(Math.max(value + delta, min), max);
