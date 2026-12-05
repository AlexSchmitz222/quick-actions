// SPDX-License-Identifier: GPL-2.0-or-later
//
// Quick Actions – swipes that change a value: volume, screen brightness, or an action
// of another extension (GNOME adapter).
//
// The volume swipe first asks providers of the well-known `volume` action (Media Deck: the
// device the music plays on) and changes this computer's volume when none takes it.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';

import {ACTION, adjustDelta, adjustSlots, clampValue} from '../core/gestures.js';
import {PROVIDER_VOLUME, parseProviderAction, volumeProviders} from '../core/actions.js';
import {FingerSwipe, toClutter} from './touchpad.js';
import {icon as namedIcon} from './icons.js';

const OSD_INTERVAL_MS = 33;     // the OSD lags when updated more often than ~30 times a second
const SEND_INTERVAL_MS = 50;    // changes for another extension are sent at most 20 times a second

const VOLUME_ICONS = ['audio-volume-muted-symbolic', 'audio-volume-low-symbolic',
    'audio-volume-medium-symbolic', 'audio-volume-high-symbolic', 'audio-volume-overamplified-symbolic'];

function volumeIcon(level) {
    if (level <= 0)
        return VOLUME_ICONS[0];
    if (level > 1)
        return VOLUME_ICONS[4];
    return VOLUME_ICONS[Math.min(Math.max(Math.ceil(level * 3), 1), 3)];
}

/** This computer's output volume, with GNOME's volume OSD. */
class LocalVolume {
    constructor() {
        this._sound = new Gio.Settings({schema_id: 'org.gnome.desktop.sound'});
        this._osdAt = 0;
    }

    begin() {}

    change(delta) {
        const control = Volume.getMixerControl();
        const sink = control?.get_default_sink();
        if (!sink)
            return;
        const max = control.get_vol_max_norm();
        const limit = this._sound.get_boolean('allow-volume-above-100-percent')
            ? control.get_vol_max_amplified() / max : 1;
        const current = sink.is_muted ? 0 : sink.volume / max;
        const level = clampValue(current, delta, 0, limit);
        sink.volume = Math.round(level * max);
        sink.push_volume();
        if (sink.is_muted && level > 0)
            sink.change_is_muted(false);

        const now = Date.now();
        if (now - this._osdAt < OSD_INTERVAL_MS)
            return;
        this._osdAt = now;
        const label = control.lookup_device_from_stream(sink)?.get_description() ?? null;
        Main.osdWindowManager.showOne(global.display.get_current_monitor(),
            namedIcon(volumeIcon(level)), label, level, limit);
    }

    end() {}
}

/** GNOME's screen brightness (all displays); GNOME shows its own OSD. */
class Brightness {
    begin() {}

    change(delta) {
        const scale = Main.brightnessManager?.globalScale;
        if (scale)
            scale.value = clampValue(scale.value, delta);
    }

    end() {}
}

/** Collects changes and sends them to a provider at most every SEND_INTERVAL_MS. */
class Sender {
    constructor(providers, provider, id) {
        this._providers = providers;
        this._provider = provider;
        this._id = id;
        this._pending = 0;
        this._timeoutId = 0;
    }

    add(delta) {
        this._pending += delta;
        if (!this._timeoutId) {
            this._timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SEND_INTERVAL_MS, () => {
                this._timeoutId = 0;
                this.flush();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    flush() {
        if (this._pending !== 0)
            this._providers.adjust(this._provider, this._id, this._pending);
        this._pending = 0;
    }

    destroy() {
        if (this._timeoutId)
            GLib.Source.remove(this._timeoutId);
        this._timeoutId = 0;
    }
}

/** An adjust action of another extension (e.g. 'HomeBar/dim'). */
class ProviderAction {
    constructor(providers, provider, id) {
        this._sender = new Sender(providers, provider, id);
    }

    begin() {}

    change(delta) {
        this._sender.add(delta);
    }

    end() {
        this._sender.flush();
    }

    destroy() {
        this._sender.destroy();
    }
}

/**
 * Volume where the music plays: on each swipe, the first provider of `volume` that takes it
 * (asked with a change of 0), otherwise this computer. Changes made while asking are kept.
 */
class RoutedVolume {
    constructor(providers) {
        this._providers = providers;
        this._local = new LocalVolume();
        this._route = null;         // null while asking, 'local', or a Sender
        this._waiting = 0;
        this._swipe = 0;
    }

    async begin() {
        const swipe = ++this._swipe;
        this._ended = false;
        this._route = null;
        this._waiting = 0;
        let route = 'local';
        for (const name of volumeProviders(this._providers.actions)) {
            // eslint-disable-next-line no-await-in-loop
            if (await this._providers.adjust(name, PROVIDER_VOLUME, 0)) {
                route = new Sender(this._providers, name, PROVIDER_VOLUME);
                break;
            }
        }
        if (swipe !== this._swipe) {    // a newer swipe started meanwhile
            route.destroy?.();
            return;
        }
        this._route = route;
        if (this._waiting !== 0)
            this.change(this._waiting);
        this._waiting = 0;
        if (this._ended)
            this._finish();
    }

    change(delta) {
        if (this._route === null)
            this._waiting += delta;
        else if (this._route === 'local')
            this._local.change(delta);
        else
            this._route.add(delta);
    }

    end() {
        this._ended = this._route === null;     // still asking: finish once answered
        if (!this._ended)
            this._finish();
    }

    _finish() {
        this._ended = false;
        if (this._route instanceof Sender) {
            this._route.flush();
            this._route.destroy();
        }
        this._route = null;
    }

    destroy() {
        this._swipe++;
        if (this._route instanceof Sender)
            this._route.destroy();
        this._route = null;
    }
}

function target(action, providers) {
    if (action === ACTION.VOLUME)
        return new RoutedVolume(providers);
    if (action === ACTION.BRIGHTNESS)
        return new Brightness();
    const provider = parseProviderAction(action);
    return provider ? new ProviderAction(providers, provider.provider, provider.id) : null;
}

/** One FingerSwipe per slot whose action changes a value. */
export class AdjustGestures {
    constructor(providers, options) {
        this._providers = providers;
        this._options = options;    // () => {speed, invert}
        this._gestures = [];
    }

    apply(assignments) {
        this.clear();
        for (const slot of adjustSlots(assignments)) {
            const value = target(slot.action, this._providers);
            if (!value)
                continue;
            const gesture = new FingerSwipe({
                actor: global.stage,
                signal: 'captured-event::touchpad',     // before GNOME's own trackers
                fingers: [slot.fingers],
                allowedModes: Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
                orientation: toClutter(slot.orientation),
            });
            gesture.connect('begin', () => value.begin());
            gesture.connect('update', (_g, _time, along) =>
                value.change(adjustDelta(along, slot.orientation, this._options())));
            gesture.connect('end', () => value.end());
            this._gestures.push({gesture, value});
        }
    }

    /** Development only: plays a swipe of `deltas` on the target of `action`. */
    simulate(action, deltas) {
        const value = target(action, this._providers);
        value.begin();
        deltas.forEach(d => value.change(d));
        value.end();
        GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
            value.destroy?.();
            return GLib.SOURCE_REMOVE;
        });
    }

    clear() {
        for (const {gesture, value} of this._gestures) {
            gesture.destroy();
            value.destroy?.();
        }
        this._gestures = [];
    }

    destroy() {
        this.clear();
    }
}
