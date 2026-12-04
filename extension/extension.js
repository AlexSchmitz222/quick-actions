// SPDX-License-Identifier: GPL-2.0-or-later
//
// Trackpad Gestures – GNOME Shell frontend.
//
// Which gesture does what and how swipes are recognized lives in core/ (desktop-independent,
// tested with node). This file wires the GNOME adapters together: GNOME's own workspace and
// overview swipes with the chosen fingers (gnome/shellTrackers.js), swipes that change a value
// (gnome/adjust.js) and actions of other extensions over D-Bus (gnome/providers.js).

import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {setTranslator} from './core/i18n.js';
import {SLOTS, readAssignments} from './core/gestures.js';
import {applyLanguage} from './gnome/language.js';
import {ShellTrackers} from './gnome/shellTrackers.js';
import {AdjustGestures} from './gnome/adjust.js';
import {Providers} from './gnome/providers.js';
import {importOnce, oldExtensionEnabled} from './gnome/migrate.js';

const SLOT_KEYS = new Set(SLOTS.map(s => s.key));

export default class TrackpadGesturesExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        applyLanguage(this, this._settings.get_string('language'));
        importOnce(this._settings);
        if (oldExtensionEnabled())
            console.warn('[trackpad-gestures] Touchpad Gesture Customization is enabled too – turn it off, both react to the same swipes');

        this._providers = new Providers();
        this._trackers = new ShellTrackers();
        this._adjust = new AdjustGestures(this._providers, () => ({
            speed: this._settings.get_double('adjust-speed'),
            invert: this._settings.get_boolean('invert-adjust'),
        }));
        this._apply();
        this._settings.connectObject('changed', (_s, key) => {
            if (key === 'language')
                applyLanguage(this, this._settings.get_string('language'));
            else if (SLOT_KEYS.has(key))
                this._apply();
        }, this);

        // development only (tools/devshell.sh): a volume swipe upwards, without a touchpad
        if (GLib.getenv('TRACKPAD_GESTURES_DEBUG') === 'volume') {
            this._debugId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 10, () => {
                this._debugId = 0;
                this._adjust.simulate('volume', [0.05, 0.05, 0.05]);
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _apply() {
        const assignments = readAssignments(key => this._settings.get_string(key));
        this._trackers.apply(assignments);
        this._adjust.apply(assignments);
    }

    disable() {
        if (this._debugId)
            GLib.Source.remove(this._debugId);
        this._debugId = 0;
        this._settings?.disconnectObject(this);
        this._adjust?.destroy();
        this._adjust = null;
        this._trackers?.destroy();
        this._trackers = null;
        this._providers?.destroy();
        this._providers = null;
        this._settings = null;
        setTranslator();
    }
}
