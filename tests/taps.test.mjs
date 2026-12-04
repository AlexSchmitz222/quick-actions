// SPDX-License-Identifier: GPL-2.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';

import {HOLD, HOLD_MS, TAP, TOUCH_SLOTS, TouchRecognizer, readTouchSlots, touchKinds} from '../extension/core/taps.js';

test('slots: tap and hold with three and four fingers', () => {
    assert.deepEqual(TOUCH_SLOTS.map(s => s.key), ['tap-3', 'hold-3', 'tap-4', 'hold-4']);
});

test('readTouchSlots keeps only usable actions', () => {
    const stored = {'tap-3': 'overview', 'hold-3': '', 'tap-4': 'nonsense', 'hold-4': 'MediaDeck/play-pause'};
    assert.deepEqual(readTouchSlots(key => stored[key]), [
        {fingers: 3, kind: TAP, key: 'tap-3', action: 'overview'},
        {fingers: 4, kind: HOLD, key: 'hold-4', action: 'MediaDeck/play-pause'},
    ]);
    assert.deepEqual(readTouchSlots(() => null), []);
});

const recognizer = (...keys) => new TouchRecognizer(touchKinds(readTouchSlots(key => (keys.includes(key) ? 'overview' : ''))));

test('tap: resting fingers lifted before HOLD_MS', () => {
    const r = recognizer('tap-3', 'hold-3');
    assert.equal(r.begin(3, 1000), true);                   // hold assigned: adapter starts the timer
    assert.equal(r.end(1000 + HOLD_MS - 1, false), TAP);
    assert.equal(r.end(2000, false), null);                 // no gesture any more
});

test('no tap when the fingers move (cancelled), rest too long, or the count is not assigned', () => {
    const r = recognizer('tap-3');
    assert.equal(r.begin(3, 0), false);                     // no hold assigned: no timer
    assert.equal(r.end(100, true), null);
    r.begin(3, 0);
    assert.equal(r.end(HOLD_MS, false), null);
    r.begin(4, 0);
    assert.equal(r.fingers, 0);
    assert.equal(r.end(100, false), null);
    r.begin(2, 0);
    assert.equal(r.end(100, false), null);
});

test('hold fires once on the timeout, lifting afterwards does nothing', () => {
    const r = recognizer('tap-4', 'hold-4');
    assert.equal(r.begin(4, 0), true);
    assert.equal(r.timeout(), HOLD);
    assert.equal(r.end(900, false), null);
    assert.equal(r.timeout(), null);

    const tapOnly = recognizer('tap-4');
    tapOnly.begin(4, 0);
    assert.equal(tapOnly.timeout(), null);
});
