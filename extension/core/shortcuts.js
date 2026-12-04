// SPDX-License-Identifier: GPL-2.0-or-later
//
// Quick Actions – keyboard shortcuts: which key combination does what, and which of GNOME's
// own shortcuts are in the way (desktop-independent, tested with node).
//
// A shortcut is a pair [accelerator, action]. Accelerators use the GTK notation
// ('<Shift><Super>s'). Actions are a built-in id (SHORTCUT_ACTION), 'app:<desktop id>',
// 'command:<command line>', an activate action of another extension ('Provider/id') or a step
// of one of its adjust actions ('Provider/id@+10': 10 % up, '@-10': down).

import {N_, _} from './i18n.js';
import {KIND_ACTIVATE, KIND_ADJUST, PROVIDER_VOLUME, parseProviderAction, providerActionId} from './actions.js';

/** Step of an adjust action on a key press, in percent of the whole range. */
export const ADJUST_STEP = 10;

export const SHORTCUT_ACTION = Object.freeze({
    SCREENSHOT_UI: 'screenshot-ui',
    SCREENSHOT_SCREEN: 'screenshot-screen',
    SCREENSHOT_WINDOW: 'screenshot-window',
    SCREEN_RECORDING: 'screen-recording',
    LOCK: 'lock',
    OVERVIEW: 'overview',
    APP_GRID: 'app-grid',
});

/** Built-in actions for shortcuts, in the order of the selection. */
export const BUILTIN_SHORTCUT_ACTIONS = [
    {id: SHORTCUT_ACTION.SCREENSHOT_UI, label: N_('Screenshot: choose area, screen or window')},
    {id: SHORTCUT_ACTION.SCREENSHOT_SCREEN, label: N_('Screenshot of the whole screen')},
    {id: SHORTCUT_ACTION.SCREENSHOT_WINDOW, label: N_('Screenshot of the active window')},
    {id: SHORTCUT_ACTION.SCREEN_RECORDING, label: N_('Screen recording')},
    {id: SHORTCUT_ACTION.LOCK, label: N_('Lock screen')},
    {id: SHORTCUT_ACTION.OVERVIEW, label: N_('Overview')},
    {id: SHORTCUT_ACTION.APP_GRID, label: N_('App grid')},
];

export const APP_PREFIX = 'app:';
export const COMMAND_PREFIX = 'command:';

/**
 * What a stored action means: {type: 'builtin'|'app'|'command'|'provider', ...} or null.
 * builtin: {id}; app: {appId}; command: {command}; provider: {provider, id}.
 */
export function parseShortcutAction(value) {
    if (typeof value !== 'string' || value === '')
        return null;
    if (BUILTIN_SHORTCUT_ACTIONS.some(a => a.id === value))
        return {type: 'builtin', id: value};
    if (value.startsWith(APP_PREFIX))
        return value.length > APP_PREFIX.length ? {type: 'app', appId: value.slice(APP_PREFIX.length)} : null;
    if (value.startsWith(COMMAND_PREFIX)) {
        const command = value.slice(COMMAND_PREFIX.length).trim();
        return command ? {type: 'command', command} : null;
    }
    const provider = parseProviderAction(value);
    if (!provider)
        return null;
    const step = /^(.+)@([+-]\d{1,3})$/.exec(provider.id);
    if (step)
        return {type: 'provider-step', provider: provider.provider, id: step[1], percent: Number(step[2])};
    return {type: 'provider', ...provider};
}

/** Stored value for a step of an adjust action: 'HomeBar/brightness:light.sofa@+10'. */
export const stepValue = (provider, id, percent) =>
    `${providerActionId(provider, id)}@${percent > 0 ? '+' : ''}${percent}`;

/** Label of a built-in shortcut action (untranslated source string), or null. */
export const builtinShortcutLabel = id => BUILTIN_SHORTCUT_ACTIONS.find(a => a.id === id)?.label ?? null;

/**
 * Choices for shortcuts from all providers: their activate actions, and for adjust actions a
 * step up and a step down (not for the well-known `volume`: the volume keys do that).
 * providers: Map name → [{id, kind, label}]. Result: [{value, label, provider}], labels translated.
 */
export function shortcutChoices(providers) {
    const choices = [];
    for (const [provider, actions] of providers) {
        for (const action of actions) {
            if (action.kind === KIND_ACTIVATE) {
                choices.push({value: providerActionId(provider, action.id), label: action.label, provider});
            } else if (action.kind === KIND_ADJUST && action.id !== PROVIDER_VOLUME) {
                choices.push({value: stepValue(provider, action.id, ADJUST_STEP),
                    label: _('%s: up').replace('%s', () => action.label), provider});
                choices.push({value: stepValue(provider, action.id, -ADJUST_STEP),
                    label: _('%s: down').replace('%s', () => action.label), provider});
            }
        }
    }
    return choices;
}

// ---- accelerators ----

/** Modifier names in GTK notation → canonical name; canonical order of ORDER. */
const MODIFIERS = {
    shift: 'Shift', control: 'Control', ctrl: 'Control', primary: 'Control', ctl: 'Control',
    alt: 'Alt', mod1: 'Alt', super: 'Super', mod4: 'Super', meta: 'Meta', hyper: 'Hyper',
};
const ORDER = ['Shift', 'Control', 'Alt', 'Super', 'Meta', 'Hyper'];

/**
 * Canonical form of an accelerator, to compare two of them: modifiers in a fixed order and
 * spelling, single letters in lower case ('<Super><Shift>S' → '<Shift><Super>s').
 * Returns null for anything that is not an accelerator (empty, unknown modifier, no key).
 */
export function normalizeAccel(accel) {
    if (typeof accel !== 'string')
        return null;
    let rest = accel.trim();
    const mods = new Set();
    for (let match; (match = /^<([^<>]+)>/.exec(rest));) {
        const mod = MODIFIERS[match[1].toLowerCase()];
        if (!mod)
            return null;
        mods.add(mod);
        rest = rest.slice(match[0].length);
    }
    if (rest === '' || /[<>\s]/.test(rest))
        return null;
    const key = rest.length === 1 ? rest.toLowerCase() : rest;
    return ORDER.filter(m => mods.has(m)).map(m => `<${m}>`).join('') + key;
}

/**
 * Reads the stored shortcuts ([[accel, action]]) and keeps the usable ones, each accelerator
 * once (the first wins): [{accel, action}] with the accelerator as stored.
 */
export function readShortcuts(stored) {
    const seen = new Set();
    const result = [];
    for (const entry of Array.isArray(stored) ? stored : []) {
        if (!Array.isArray(entry) || entry.length < 2)
            continue;
        const [accel, action] = entry;
        const key = normalizeAccel(accel);
        if (!key || seen.has(key) || !parseShortcutAction(action))
            continue;
        seen.add(key);
        result.push({accel, action});
    }
    return result;
}

/**
 * GNOME's shortcuts that use one of `accels`.
 * bindings: [{schema, key, accels: [...]}] (the settings of GNOME's keybinding schemas).
 * Result: [{schema, key, accel}] with `accel` as GNOME stores it.
 */
export function findConflicts(accels, bindings) {
    const wanted = new Set(accels.map(normalizeAccel).filter(Boolean));
    const conflicts = [];
    for (const {schema, key, accels: theirs} of bindings) {
        for (const accel of theirs) {
            if (wanted.has(normalizeAccel(accel)))
                conflicts.push({schema, key, accel});
        }
    }
    return conflicts;
}

// ---- GNOME shortcuts that were taken over ----
//
// While a shortcut of Quick Actions uses a combination GNOME has too, it is removed from
// GNOME's setting and remembered (setting `freed-bindings`, entries 'schema|key|accel'), so it
// can be put back when the shortcut changes or the extension is turned off.

export const freedEntry = ({schema, key, accel}) => `${schema}|${key}|${accel}`;

export function parseFreed(entry) {
    const parts = typeof entry === 'string' ? entry.split('|') : [];
    if (parts.length !== 3 || parts.some(p => p === ''))
        return null;
    const [schema, key, accel] = parts;
    return {schema, key, accel};
}

/** GNOME's value without the taken-over accelerators (compared in canonical form). */
export function withoutAccels(current, remove) {
    const gone = new Set(remove.map(normalizeAccel));
    return current.filter(a => !gone.has(normalizeAccel(a)));
}

/** GNOME's value with accelerators put back that are not in it any more. */
export function withAccels(current, add) {
    const have = new Set(current.map(normalizeAccel));
    const result = [...current];
    for (const accel of add) {
        if (!have.has(normalizeAccel(accel))) {
            result.push(accel);
            have.add(normalizeAccel(accel));
        }
    }
    return result;
}

