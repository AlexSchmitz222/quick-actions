// SPDX-License-Identifier: GPL-2.0-or-later
//
// Quick Actions – actions offered by other extensions, and the settings import from
// Touchpad Gesture Customization (desktop-independent, tested with node).
//
// Other extensions offer actions through the D-Bus interface io.github.alexschmitz222.Actions1
// (contract: HACKING.md "Actions1"). Each provider owns a bus name with the prefix
// PROVIDER_PREFIX; quick-actions finds them by that prefix, so a new integration needs
// no change here.

import {ACTION, HORIZONTAL, SLOTS, VERTICAL, allowedIn} from './gestures.js';

export const INTERFACE = 'io.github.alexschmitz222.Actions1';
export const PROVIDER_PREFIX = 'io.github.alexschmitz222.Actions.';

/**
 * Object paths of providers start with this, followed by the provider name:
 * /io/github/alexschmitz222/Actions/MediaDeck. Extensions share GNOME Shell's bus connection,
 * so every provider needs its own path (one path can be exported only once per connection).
 */
export const PATH_PREFIX = '/io/github/alexschmitz222/Actions/';

/** Object path of a provider. */
export const providerPath = name => PATH_PREFIX + name;

/** Provider name from an object path, null for other paths. */
export function providerFromPath(path) {
    if (typeof path !== 'string' || !path.startsWith(PATH_PREFIX))
        return null;
    return providerName(PROVIDER_PREFIX + path.slice(PATH_PREFIX.length));
}

export const KIND_ADJUST = 'adjust';
export const KIND_ACTIVATE = 'activate';

/**
 * Well-known action id: a provider that offers `volume` changes the volume where the music
 * plays (Media Deck: the device Spotify Connect plays on). The built-in volume gesture asks
 * such providers first and falls back to this computer's volume.
 */
export const PROVIDER_VOLUME = 'volume';

/** Provider name from its bus name, e.g. 'MediaDeck'; null for other names. */
export function providerName(busName) {
    if (typeof busName !== 'string' || !busName.startsWith(PROVIDER_PREFIX))
        return null;
    const name = busName.slice(PROVIDER_PREFIX.length);
    return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : null;
}

/** Setting value for a provider action: 'MediaDeck/volume'. */
export const providerActionId = (provider, id) => `${provider}/${id}`;

/** {provider, id} of a provider action setting value, null for built-in actions. */
export function parseProviderAction(value) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\/(.+)$/.exec(value ?? '');
    return match ? {provider: match[1], id: match[2]} : null;
}

/**
 * Checks a ListActions() reply (a(sss): id, kind, label) and keeps the usable entries:
 * [{id, kind, label}]. Unknown kinds and malformed entries are dropped.
 */
export function parseActionList(reply) {
    if (!Array.isArray(reply))
        return [];
    return reply
        .filter(e => Array.isArray(e) && e.length >= 3 && e.every(v => typeof v === 'string') && e[0] !== '')
        .map(([id, kind, label]) => ({id, kind, label: label || id}))
        .filter(a => a.kind === KIND_ADJUST || a.kind === KIND_ACTIVATE);
}

/**
 * Choices for gesture swipes from all providers: their adjust actions, except the
 * well-known `volume` (that one is part of the built-in volume gesture).
 * providers: Map name → [{id, kind, label}]. Result: [{value, label, provider}].
 */
export function swipeChoices(providers) {
    const choices = [];
    for (const [provider, actions] of providers) {
        for (const action of actions) {
            if (action.kind === KIND_ADJUST && action.id !== PROVIDER_VOLUME)
                choices.push({value: providerActionId(provider, action.id), label: action.label, provider});
        }
    }
    return choices;
}

/** Providers to ask for the volume, in a stable order: those offering `volume` as adjust. */
export const volumeProviders = providers =>
    [...providers].filter(([, actions]) => actions.some(a => a.id === PROVIDER_VOLUME && a.kind === KIND_ADJUST))
        .map(([name]) => name)
        .sort();

// ---- import from Touchpad Gesture Customization ----

/** Its keys for the slots of this extension. */
const OLD_KEYS = {
    [`3-${HORIZONTAL}`]: 'horizontal-swipe-3-fingers-gesture',
    [`3-${VERTICAL}`]: 'vertical-swipe-3-fingers-gesture',
    [`4-${HORIZONTAL}`]: 'horizontal-swipe-4-fingers-gesture',
    [`4-${VERTICAL}`]: 'vertical-swipe-4-fingers-gesture',
};

/** Its gesture names → actions here; others (window switching, media …) have no match yet. */
const OLD_ACTIONS = {
    NONE: ACTION.NONE,
    WORKSPACE_SWITCHING: ACTION.WORKSPACES,
    OVERVIEW_NAVIGATION: ACTION.OVERVIEW,
    VOLUME_CONTROL: ACTION.VOLUME,
    BRIGHTNESS_CONTROL: ACTION.BRIGHTNESS,
};

/**
 * Settings to take over from Touchpad Gesture Customization.
 * `read(key)` returns its stored value or null. Result: {settings: {key: action},
 * skipped: [{key, value}]} – skipped values have no equivalent here (or not in that direction).
 */
export function importOldSettings(read) {
    const settings = {}, skipped = [];
    for (const slot of SLOTS) {
        const value = read(OLD_KEYS[`${slot.fingers}-${slot.orientation}`]);
        if (value === null || value === undefined)
            continue;
        const action = OLD_ACTIONS[value];
        if (action !== undefined && allowedIn(action, slot.orientation))
            settings[slot.key] = action;
        else
            skipped.push({key: slot.key, value});
    }
    return {settings, skipped};
}

/** Old setting with the same meaning: swipe speed for the adjusted values. */
export const OLD_SPEED_KEYS = ['volume-control-speed', 'brightness-control-speed'];

/** Speed to take over: the mean of the old volume and brightness speeds, within limits. */
export function importSpeed(speeds) {
    const valid = speeds.filter(s => typeof s === 'number' && Number.isFinite(s) && s > 0);
    if (valid.length === 0)
        return null;
    const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
    return Math.min(Math.max(mean, 0.25), 4);
}
