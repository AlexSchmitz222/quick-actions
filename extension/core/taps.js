// SPDX-License-Identifier: GPL-2.0-or-later
//
// Quick Actions – taps and holds with three or four fingers (desktop-independent, tested
// with node).
//
// They are built on libinput's hold gesture: it begins when fingers rest on the touchpad
// without moving (about 0.2 s after they touch it), ends when they are lifted and is
// cancelled when they start to move (then it is a swipe). Quicker taps are no gesture at all:
// libinput turns them into clicks (tap to click; three fingers = middle click).
//
//   tap:  the fingers rest briefly and are lifted before HOLD_MS
//   hold: the fingers still rest after HOLD_MS (fires while they rest)
//
// Each slot is assigned an action in the notation of the keyboard shortcuts
// (core/shortcuts.js), or '' for nothing.

import {parseShortcutAction} from './shortcuts.js';

export const TAP = 'tap';
export const HOLD = 'hold';

/** Time in ms from the begin of the hold gesture after which it counts as a hold. */
export const HOLD_MS = 500;

/** The slots, in the order of the settings; key = settings key. */
export const TOUCH_SLOTS = [3, 4].flatMap(fingers => [TAP, HOLD].map(kind => ({
    fingers,
    kind,
    key: `${kind}-${fingers}`,
})));

/** Reads the assigned slots: [{fingers, kind, key, action}], only those with a usable action. */
export function readTouchSlots(read) {
    return TOUCH_SLOTS.map(slot => ({...slot, action: read(slot.key) ?? ''}))
        .filter(slot => parseShortcutAction(slot.action) !== null);
}

/**
 * Recognizes taps and holds. Feed it the hold gesture events:
 *   begin(fingers, time) → true if the adapter should call timeout() after HOLD_MS
 *   end(time, cancelled) → TAP or null
 *   timeout()            → HOLD or null
 * Times in ms. `kinds` maps a finger count to the kinds that have an action
 * (Map 3 → Set ['tap']); others are ignored.
 */
export class TouchRecognizer {
    constructor(kinds = new Map()) {
        this.kinds = kinds;
        this._fingers = 0;
        this._start = 0;
    }

    begin(fingers, time) {
        const kinds = this.kinds.get(fingers);
        this._fingers = kinds?.size ? fingers : 0;
        this._start = time;
        return Boolean(kinds?.has(HOLD));
    }

    end(time, cancelled) {
        const fingers = this._fingers;
        this._fingers = 0;
        if (!fingers || cancelled || time - this._start >= HOLD_MS)
            return null;
        return this.kinds.get(fingers).has(TAP) ? TAP : null;
    }

    timeout() {
        const fingers = this._fingers;
        this._fingers = 0;     // a hold fires once; lifting the fingers afterwards does nothing
        return fingers && this.kinds.get(fingers).has(HOLD) ? HOLD : null;
    }

    /** The finger count of the current gesture (0: none or ignored). */
    get fingers() {
        return this._fingers;
    }
}

/** Kinds per finger count, for TouchRecognizer, from readTouchSlots. */
export function touchKinds(slots) {
    const kinds = new Map();
    for (const {fingers, kind} of slots) {
        if (!kinds.has(fingers))
            kinds.set(fingers, new Set());
        kinds.get(fingers).add(kind);
    }
    return kinds;
}
