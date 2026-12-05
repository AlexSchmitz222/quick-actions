// SPDX-License-Identifier: GPL-2.0-or-later
//
// Quick Actions – GNOME Shell frontend.
//
// Which gesture does what and how swipes are recognized lives in core/ (desktop-independent,
// tested with node). This file wires the GNOME adapters together: GNOME's own workspace and
// overview swipes with the chosen fingers (gnome/shellTrackers.js), swipes that change a value
// (gnome/adjust.js), keyboard shortcuts (gnome/shortcuts.js), taps and holds with three or four
// fingers (gnome/taps.js) and actions of other extensions over D-Bus (gnome/providers.js).

import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {setTranslator} from './core/i18n.js';
import {SLOTS, readAssignments} from './core/gestures.js';
import {readShortcuts} from './core/shortcuts.js';
import {TOUCH_SLOTS, readTouchSlots} from './core/taps.js';
import {applyLanguage} from './gnome/language.js';
import {ShellTrackers} from './gnome/shellTrackers.js';
import {AdjustGestures} from './gnome/adjust.js';
import {Providers} from './gnome/providers.js';
import {Shortcuts} from './gnome/shortcuts.js';
import {TouchGestures} from './gnome/taps.js';
import {pressAccel} from './gnome/debug.js';
import {importOnce, oldExtensionEnabled} from './gnome/migrate.js';
import {setIconsDir} from './gnome/icons.js';

const SLOT_KEYS = new Set(SLOTS.map(s => s.key));
const TOUCH_KEYS = new Set(TOUCH_SLOTS.map(s => s.key));

export default class QuickActionsExtension extends Extension {
    enable() {
        setIconsDir(this.dir.get_child('icons'), 'quick-actions');
        this._settings = this.getSettings();
        applyLanguage(this, this._settings.get_string('language'));
        importOnce(this._settings);
        if (oldExtensionEnabled())
            console.warn('[quick-actions] Touchpad Gesture Customization is enabled too – turn it off, both react to the same swipes');

        this._providers = new Providers();
        this._trackers = new ShellTrackers();
        this._adjust = new AdjustGestures(this._providers, () => ({
            speed: this._settings.get_double('adjust-speed'),
            invert: this._settings.get_boolean('invert-adjust'),
        }));
        this._shortcuts = new Shortcuts(this._settings, this._providers);
        this._touch = new TouchGestures(value => this._shortcuts.run(value));
        this._apply();
        this._applyShortcuts();
        this._applyTouch();
        this._settings.connectObject('changed', (_s, key) => {
            if (key === 'language')
                applyLanguage(this, this._settings.get_string('language'));
            else if (SLOT_KEYS.has(key))
                this._apply();
            else if (key === 'shortcuts')
                this._applyShortcuts();
            else if (TOUCH_KEYS.has(key))
                this._applyTouch();
        }, this);

        // development only (tools/devshell.sh): QUICK_ACTIONS_DEBUG=volume plays a volume swipe
        // upwards, press:<keys> presses a key combination, tap-3 / hold-4 / … runs what that touch
        // gesture is assigned, anything else runs that shortcut action
        const debug = GLib.getenv('QUICK_ACTIONS_DEBUG');
        if (debug) {
            this._debugId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 10, () => {
                this._debugId = 0;
                if (debug === 'volume')
                    this._adjust.simulate('volume', [0.05, 0.05, 0.05]);
                else if (debug.startsWith('press:'))
                    pressAccel(debug.slice('press:'.length));
                else if (TOUCH_KEYS.has(debug))
                    this._touch.simulate(debug);
                else
                    this._shortcuts.run(debug);
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _apply() {
        const assignments = readAssignments(key => this._settings.get_string(key));
        this._trackers.apply(assignments);
        this._adjust.apply(assignments);
    }

    _applyShortcuts() {
        this._shortcuts.apply(readShortcuts(this._settings.get_value('shortcuts').deepUnpack()));
    }

    _applyTouch() {
        this._touch.apply(readTouchSlots(key => this._settings.get_string(key)));
    }

    disable() {
        if (this._debugId)
            GLib.Source.remove(this._debugId);
        this._debugId = 0;
        this._settings?.disconnectObject(this);
        this._touch?.destroy();
        this._touch = null;
        this._shortcuts?.destroy();
        this._shortcuts = null;
        this._adjust?.destroy();
        this._adjust = null;
        this._trackers?.destroy();
        this._trackers = null;
        this._providers?.destroy();
        this._providers = null;
        this._settings = null;
        setTranslator();
        setIconsDir(null);
    }
}
