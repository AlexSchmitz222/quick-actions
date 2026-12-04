// SPDX-License-Identifier: GPL-2.0-or-later
//
// Trackpad Gestures – GNOME's own swipes for workspaces and the overview, with the chosen
// finger counts (GNOME adapter).
//
// GNOME Shell drives the workspace switch, the overview and the app grid with SwipeTrackers
// whose touchpad gesture reacts to any swipe with 3 or more fingers. Like Touchpad Gesture
// Customization, this module unplugs that touchpad gesture and plugs in a FingerSwipe that
// only reacts to the assigned finger counts. GNOME's animations stay exactly as they are;
// disable() plugs the original gestures back in. These are private parts of GNOME Shell
// (checked for GNOME 50); a tracker that is not found is left alone with a warning.

import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {ACTION, fingersFor, trackerDelta} from '../core/gestures.js';
import {FingerSwipe} from './touchpad.js';

const TOUCHPAD_SCHEMA = 'org.gnome.desktop.peripherals.touchpad';

/** GNOME's trackers: where they live, which actor their gesture listens on, what drives them. */
function shellTrackers() {
    const controls = Main.overview._overview?._controls;
    return [
        {name: 'workspaces', action: ACTION.WORKSPACES,
            tracker: Main.wm._workspaceAnimation?._swipeTracker, actor: global.stage},
        {name: 'overview', action: ACTION.OVERVIEW,
            tracker: Main.overview._swipeTracker, actor: global.stage},
        // inside the overview, horizontal swipes move between workspaces and app grid pages
        {name: 'overview workspaces', action: ACTION.WORKSPACES,
            tracker: controls?._workspacesDisplay?._swipeTracker, actor: Main.layoutManager.overviewGroup},
        {name: 'app grid', action: ACTION.WORKSPACES,
            tracker: controls?._appDisplay?._swipeTracker, actor: controls?._appDisplay?._scrollView},
    ];
}

export class ShellTrackers {
    constructor() {
        this._taken = [];
        this._touchpad = Gio.SettingsSchemaSource.get_default()?.lookup(TOUCHPAD_SCHEMA, true)
            ? new Gio.Settings({schema_id: TOUCHPAD_SCHEMA}) : null;
    }

    /** Plugs in FingerSwipes for the current assignments (see core/gestures.js). */
    apply(assignments) {
        this.restore();
        const naturalScroll = () => this._touchpad?.get_boolean('natural-scroll') ?? false;
        for (const {name, action, tracker, actor} of shellTrackers()) {
            const original = tracker?._touchpadGesture;
            if (!original || !actor || typeof tracker._beginTouchpadGesture !== 'function') {
                console.warn(`[trackpad-gestures] GNOME's ${name} swipe not found, left as it is`);
                continue;
            }
            actor.disconnectObject(original);
            const gesture = new FingerSwipe({
                actor,
                signal: 'event::touchpad',
                fingers: fingersFor(assignments, action),
                allowedModes: tracker._allowedModes,
                orientation: tracker.orientation,
                toDelta: along => trackerDelta(along, naturalScroll()),
            });
            gesture.connect('begin', tracker._beginTouchpadGesture.bind(tracker));
            gesture.connect('update', tracker._updateTouchpadGesture.bind(tracker));
            gesture.connect('end', tracker._endTouchpadGesture.bind(tracker));
            const bindings = [
                tracker.bind_property('enabled', gesture, 'enabled', GObject.BindingFlags.SYNC_CREATE),
                tracker.bind_property('orientation', gesture, 'orientation', GObject.BindingFlags.SYNC_CREATE),
            ];
            tracker._touchpadGesture = gesture;
            this._taken.push({tracker, actor, original, gesture, bindings});
        }
    }

    /** Plugs GNOME's own gestures back in. */
    restore() {
        for (const {tracker, actor, original, gesture, bindings} of this._taken.reverse()) {
            bindings.forEach(b => b.unbind());
            gesture.destroy();
            if (tracker._touchpadGesture === gesture)
                tracker._touchpadGesture = original;
            // the way GNOME's TouchpadSwipeGesture connects itself
            actor.connectObject('event::touchpad', original._handleEvent.bind(original), original);
        }
        this._taken = [];
    }

    destroy() {
        this.restore();
        this._touchpad = null;
    }
}
