// SPDX-License-Identifier: GPL-2.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';

import {
    ACTION, HORIZONTAL, SLOTS, SWIPE_DISTANCE, SwipeRecognizer, VERTICAL,
    adjustDelta, adjustSlots, allowedIn, clampValue, fingersFor, readAssignments, trackerDelta,
} from '../extension/core/gestures.js';

const settingsOf = values => key => values[key] ?? '';

test('slots: 3 and 4 fingers, each horizontal and vertical, with their settings keys', () => {
    assert.deepEqual(SLOTS.map(s => s.key),
        ['swipe-3-horizontal', 'swipe-3-vertical', 'swipe-4-horizontal', 'swipe-4-vertical']);
});

test('workspaces only horizontal, overview only vertical, adjust actions and providers both ways', () => {
    assert.equal(allowedIn(ACTION.WORKSPACES, HORIZONTAL), true);
    assert.equal(allowedIn(ACTION.WORKSPACES, VERTICAL), false);
    assert.equal(allowedIn(ACTION.OVERVIEW, HORIZONTAL), false);
    assert.equal(allowedIn(ACTION.VOLUME, VERTICAL), true);
    assert.equal(allowedIn('HomeBar/dim', HORIZONTAL), true);
});

test('readAssignments: unfitting or empty values count as nothing', () => {
    const assignments = readAssignments(settingsOf({
        'swipe-3-horizontal': 'workspaces',
        'swipe-3-vertical': 'workspaces',      // not possible vertically
        'swipe-4-vertical': 'volume',
    }));
    assert.deepEqual(assignments.map(a => a.action), ['workspaces', 'none', 'none', 'volume']);
});

test('fingersFor and adjustSlots split GNOME animations from adjusted values', () => {
    const assignments = readAssignments(settingsOf({
        'swipe-3-horizontal': 'workspaces',
        'swipe-3-vertical': 'overview',
        'swipe-4-horizontal': 'brightness',
        'swipe-4-vertical': 'HomeBar/dim',
    }));
    assert.deepEqual(fingersFor(assignments, ACTION.WORKSPACES), [3]);
    assert.deepEqual(fingersFor(assignments, ACTION.OVERVIEW), [3]);
    assert.deepEqual(adjustSlots(assignments).map(a => a.action), ['brightness', 'HomeBar/dim']);
});

// ---- recognizer ----

const swipe = (recognizer, fingers, moves) => {
    const out = [recognizer.feed({phase: 'begin', fingers, dx: 0, dy: 0})];
    for (const [dx, dy] of moves)
        out.push(recognizer.feed({phase: 'update', fingers, dx, dy}));
    out.push(recognizer.feed({phase: 'end', fingers}));
    return out;
};

test('recognizer: a vertical 4-finger swipe begins after the threshold and ends', () => {
    const r = new SwipeRecognizer({fingers: [4], orientation: VERTICAL});
    const out = swipe(r, 4, [[0, -5], [1, -8], [0, -6], [0, -10]]);
    assert.deepEqual(out.map(o => o.emit), [null, null, null, 'begin', 'update', 'end']);
    assert.equal(out[3].along, -6);
    assert.equal(out[4].along, -10);
    assert.deepEqual(out.map(o => o.claim), [false, false, false, true, true, true]);
    assert.equal(r.handling, false);
});

test('recognizer: other finger counts and the other direction are left alone', () => {
    const r = new SwipeRecognizer({fingers: [4], orientation: VERTICAL});
    assert.ok(swipe(r, 3, [[0, -20], [0, -20]]).every(o => o.emit === null && !o.claim));
    assert.ok(swipe(r, 4, [[20, 1], [20, 0]]).every(o => o.emit === null && !o.claim));
    // and the next swipe starts fresh
    assert.equal(swipe(r, 4, [[0, 20]])[1].emit, 'begin');
});

test('recognizer: several finger counts, and a swipe ended before the threshold emits nothing', () => {
    const r = new SwipeRecognizer({fingers: [3, 4], orientation: HORIZONTAL});
    assert.equal(swipe(r, 3, [[20, 0]])[1].emit, 'begin');
    assert.deepEqual(swipe(r, 4, [[5, 0]]).map(o => o.emit), [null, null, null]);
});

test('recognizer: cancel ends a running swipe, reset drops it silently', () => {
    const r = new SwipeRecognizer({fingers: [3], orientation: HORIZONTAL});
    r.feed({phase: 'begin', fingers: 3});
    r.feed({phase: 'update', fingers: 3, dx: 30, dy: 0});
    assert.equal(r.handling, true);
    assert.equal(r.feed({phase: 'cancel', fingers: 3}).emit, 'end');
    r.feed({phase: 'update', fingers: 3, dx: 30, dy: 0});
    r.reset();
    assert.equal(r.handling, false);
});

// ---- values ----

test('trackerDelta reverses with natural scrolling, like GNOME', () => {
    assert.equal(trackerDelta(10, false), 10);
    assert.equal(trackerDelta(10, true), -10);
});

test('adjustDelta: up and right are louder, a full swipe is the whole range', () => {
    assert.equal(adjustDelta(-SWIPE_DISTANCE[VERTICAL], VERTICAL), 1);
    assert.equal(adjustDelta(SWIPE_DISTANCE[HORIZONTAL] / 2, HORIZONTAL), 0.5);
    assert.equal(adjustDelta(-30, VERTICAL, {speed: 2}), 0.2);
    assert.equal(adjustDelta(-30, VERTICAL, {invert: true}), -0.1);
});

test('clampValue keeps the range', () => {
    assert.equal(clampValue(0.9, 0.3), 1);
    assert.equal(clampValue(0.1, -0.3), 0);
    assert.equal(clampValue(1.2, 0.1, 0, 1.5), 1.3);
});
