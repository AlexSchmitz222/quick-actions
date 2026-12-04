// SPDX-License-Identifier: GPL-2.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';

import {
    KIND_ACTIVATE, KIND_ADJUST, PATH_PREFIX, PROVIDER_PREFIX, providerFromPath, providerPath, importOldSettings, importSpeed, parseActionList,
    parseProviderAction, providerActionId, providerName, swipeChoices, volumeProviders,
} from '../extension/core/actions.js';

test('providerName: only names with the prefix and a plain suffix', () => {
    assert.equal(providerName(`${PROVIDER_PREFIX}MediaDeck`), 'MediaDeck');
    assert.equal(providerName('org.mpris.MediaPlayer2.spotify'), null);
    assert.equal(providerName(`${PROVIDER_PREFIX}Media.Deck`), null);
    assert.equal(providerName(`${PROVIDER_PREFIX}`), null);
    assert.equal(providerName(null), null);
});

test('every provider has its own object path', () => {
    assert.equal(providerPath('MediaDeck'), '/io/github/alexschmitz222/Actions/MediaDeck');
    assert.equal(providerFromPath(providerPath('MediaDeck')), 'MediaDeck');
    assert.equal(providerFromPath('/io/github/alexschmitz222/Actions'), null);
    assert.equal(providerFromPath(`${PATH_PREFIX}Media/Deck`), null);
    assert.equal(providerFromPath(null), null);
});

test('provider action ids round-trip, built-in ids are not provider actions', () => {
    assert.deepEqual(parseProviderAction(providerActionId('HomeBar', 'dim')), {provider: 'HomeBar', id: 'dim'});
    assert.equal(parseProviderAction('volume'), null);
    assert.equal(parseProviderAction(''), null);
});

test('parseActionList keeps well-formed adjust and activate entries', () => {
    const list = parseActionList([
        ['volume', 'adjust', 'Volume where the music plays'],
        ['scene', 'activate', ''],
        ['odd', 'toggle', 'Unknown kind'],
        ['', 'adjust', 'No id'],
        ['short', 'adjust'],
        'garbage',
    ]);
    assert.deepEqual(list, [
        {id: 'volume', kind: KIND_ADJUST, label: 'Volume where the music plays'},
        {id: 'scene', kind: KIND_ACTIVATE, label: 'scene'},
    ]);
    assert.deepEqual(parseActionList(null), []);
});

test('swipeChoices lists adjust actions except the well-known volume', () => {
    const providers = new Map([
        ['MediaDeck', [{id: 'volume', kind: KIND_ADJUST, label: 'Volume'}]],
        ['HomeBar', [{id: 'dim', kind: KIND_ADJUST, label: 'Dim the lights'}, {id: 'scene', kind: KIND_ACTIVATE, label: 'Scene'}]],
    ]);
    assert.deepEqual(swipeChoices(providers), [{value: 'HomeBar/dim', label: 'Dim the lights', provider: 'HomeBar'}]);
    assert.deepEqual(volumeProviders(providers), ['MediaDeck']);
});

test('importOldSettings maps the user\'s Touchpad Gesture Customization setup', () => {
    const old = {
        'horizontal-swipe-3-fingers-gesture': 'WORKSPACE_SWITCHING',
        'vertical-swipe-3-fingers-gesture': 'OVERVIEW_NAVIGATION',
        'horizontal-swipe-4-fingers-gesture': 'BRIGHTNESS_CONTROL',
        'vertical-swipe-4-fingers-gesture': 'VOLUME_CONTROL',
    };
    const {settings, skipped} = importOldSettings(key => old[key] ?? null);
    assert.deepEqual(settings, {
        'swipe-3-horizontal': 'workspaces',
        'swipe-3-vertical': 'overview',
        'swipe-4-horizontal': 'brightness',
        'swipe-4-vertical': 'volume',
    });
    assert.deepEqual(skipped, []);
});

test('importOldSettings skips gestures without an equivalent', () => {
    const old = {
        'horizontal-swipe-3-fingers-gesture': 'WINDOW_SWITCHING',
        'vertical-swipe-4-fingers-gesture': 'WORKSPACE_SWITCHING',   // vertical workspaces: not here
    };
    const {settings, skipped} = importOldSettings(key => old[key] ?? null);
    assert.deepEqual(settings, {});
    assert.deepEqual(skipped, [
        {key: 'swipe-3-horizontal', value: 'WINDOW_SWITCHING'},
        {key: 'swipe-4-vertical', value: 'WORKSPACE_SWITCHING'},
    ]);
});

test('importSpeed averages the old speeds within limits', () => {
    assert.equal(importSpeed([1, 2]), 1.5);
    assert.equal(importSpeed([10]), 4);
    assert.equal(importSpeed([0, NaN]), null);
});
