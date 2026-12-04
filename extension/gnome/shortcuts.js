// SPDX-License-Identifier: GPL-2.0-or-later
//
// Quick Actions – keyboard shortcuts in GNOME Shell (GNOME adapter).
//
// Grabs each combination with Mutter (like GNOME does for gnome-settings-daemon), takes over
// GNOME's own shortcuts that use the same combination (gnome/keybindings.js), and runs the
// action: GNOME's screenshot and recording UI, lock, overview, an app, a command, or an action
// of another extension over D-Bus.

import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Screenshot from 'resource:///org/gnome/shell/ui/screenshot.js';
import * as Util from 'resource:///org/gnome/shell/misc/util.js';

import {SHORTCUT_ACTION, parseShortcutAction} from '../core/shortcuts.js';
import {TakenOver} from './keybindings.js';

const MODES = Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP;

/** gnome-settings-daemon lets go of a taken-over combination a moment later. */
const RETRY_MS = 1000;

async function screenshotScreen() {
    const shooter = new Shell.Screenshot();
    const [content] = await shooter.screenshot_stage_to_content();
    await Screenshot.captureScreenshot(content.get_texture(), null, 1, null);
}

async function screenshotWindow() {
    const actor = global.display.focus_window?.get_compositor_private();
    if (!actor)
        return;
    const content = actor.paint_to_content(null);
    await Screenshot.captureScreenshot(content.get_texture(), null, 1, null);
}

function toggleAppGrid() {
    if (Main.overview.visible && Main.overview.dash.showAppsButton.checked)
        Main.overview.hide();
    else
        Main.overview.showApps();
}

const BUILTIN = {
    [SHORTCUT_ACTION.SCREENSHOT_UI]: () => Screenshot.showScreenshotUI(),
    [SHORTCUT_ACTION.SCREENSHOT_SCREEN]: screenshotScreen,
    [SHORTCUT_ACTION.SCREENSHOT_WINDOW]: screenshotWindow,
    [SHORTCUT_ACTION.SCREEN_RECORDING]: () => Screenshot.showScreenRecordingUI(),
    [SHORTCUT_ACTION.LOCK]: () => Main.screenShield?.lock(true),
    [SHORTCUT_ACTION.OVERVIEW]: () => Main.overview.toggle(),
    [SHORTCUT_ACTION.APP_GRID]: toggleAppGrid,
};

export class Shortcuts {
    constructor(settings, providers) {
        this._providers = providers;
        this._takenOver = new TakenOver(settings);
        this._grabs = new Map();    // Mutter's action number → stored action
        this._retryId = 0;
        global.display.connectObject('accelerator-activated', (_display, action) => {
            const value = this._grabs.get(action);
            if (value !== undefined)
                this.run(value);
        }, this);
    }

    /** shortcuts: [{accel, action}] (core/shortcuts.js readShortcuts). */
    apply(shortcuts) {
        this._ungrabAll();
        const tookOver = this._takenOver.update(shortcuts.map(s => s.accel));
        const failed = this._grab(shortcuts);
        if (failed.length > 0 && tookOver) {
            this._retryId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, RETRY_MS, () => {
                this._retryId = 0;
                this._warn(this._grab(failed));
                return GLib.SOURCE_REMOVE;
            });
        } else {
            this._warn(failed);
        }
    }

    _grab(shortcuts) {
        const failed = [];
        for (const shortcut of shortcuts) {
            const action = global.display.grab_accelerator(shortcut.accel, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT);
            if (action === Meta.KeyBindingAction.NONE) {
                failed.push(shortcut);
                continue;
            }
            Main.wm.allowKeybinding(Meta.external_binding_name_for_action(action), MODES);
            this._grabs.set(action, shortcut.action);
        }
        return failed;
    }

    _warn(failed) {
        for (const {accel} of failed)
            console.warn(`[quick-actions] ${accel} is used elsewhere and cannot be grabbed`);
    }

    /** Runs a stored action (also used by the development hook). */
    run(value) {
        const action = parseShortcutAction(value);
        try {
            switch (action?.type) {
            case 'builtin':
                Promise.resolve(BUILTIN[action.id]?.())
                    .catch(e => console.warn(`[quick-actions] ${action.id}: ${e.message}`));
                break;
            case 'app': {
                const app = Shell.AppSystem.get_default().lookup_app(action.appId);
                if (app)
                    app.activate();
                else
                    console.warn(`[quick-actions] app ${action.appId} not found`);
                break;
            }
            case 'command':
                Util.spawnCommandLine(action.command);
                break;
            case 'provider':
                this._providers.activate(action.provider, action.id);
                break;
            case 'provider-step':
                this._providers.adjust(action.provider, action.id, action.percent / 100);
                break;
            }
        } catch (e) {
            console.warn(`[quick-actions] ${value}: ${e.message}`);
        }
    }

    _ungrabAll() {
        if (this._retryId)
            GLib.Source.remove(this._retryId);
        this._retryId = 0;
        for (const action of this._grabs.keys()) {
            global.display.ungrab_accelerator(action);
            Main.wm.allowKeybinding(Meta.external_binding_name_for_action(action), Shell.ActionMode.NONE);
        }
        this._grabs.clear();
    }

    destroy() {
        this._ungrabAll();
        global.display.disconnectObject(this);
        this._takenOver.restoreAll();
    }
}
