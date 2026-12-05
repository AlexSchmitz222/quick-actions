// SPDX-License-Identifier: GPL-2.0-or-later
//
// Quick Actions – the keyboard shortcuts in the preferences window (libadwaita): a list of
// shortcuts and a dialog to add or change one (record the keys, choose the action). The same
// dialog, without keys, chooses the action of a tap or hold with three or four fingers.

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {_, format} from '../core/i18n.js';
import {
    APP_PREFIX, BUILTIN_SHORTCUT_ACTIONS, COMMAND_PREFIX, builtinShortcutLabel, findConflicts,
    normalizeAccel, parseShortcutAction, readShortcuts,
} from '../core/shortcuts.js';
import {bindingSummary, gnomeBindings, takenOver} from './keybindings.js';
import {iconName} from './icons.js';

const MODIFIER_KEYS = new Set([
    Gdk.KEY_Shift_L, Gdk.KEY_Shift_R, Gdk.KEY_Control_L, Gdk.KEY_Control_R, Gdk.KEY_Alt_L,
    Gdk.KEY_Alt_R, Gdk.KEY_Super_L, Gdk.KEY_Super_R, Gdk.KEY_Meta_L, Gdk.KEY_Meta_R,
    Gdk.KEY_Hyper_L, Gdk.KEY_Hyper_R, Gdk.KEY_ISO_Level3_Shift, Gdk.KEY_Caps_Lock,
]);

/** Installed apps for the selection: [{id, name}], by name. */
function installedApps() {
    return Gio.AppInfo.get_all()
        .filter(a => a.should_show() && a.get_id())
        .map(a => ({id: a.get_id(), name: a.get_display_name()}))
        .sort((a, b) => a.name.localeCompare(b.name));
}

const readList = settings => readShortcuts(settings.get_value('shortcuts').deepUnpack());

function writeList(settings, list) {
    settings.set_value('shortcuts', new GLib.Variant('a(ss)', list.map(s => [s.accel, s.action])));
}

/** What GNOME uses this combination for (taken over or still GNOME's), or null. */
function gnomeUse(settings, accel, bindings) {
    const key = normalizeAccel(accel);
    const taken = takenOver(settings).find(e => normalizeAccel(e.accel) === key);
    const found = taken ?? findConflicts([accel], bindings)[0];
    return found ? bindingSummary(found.schema, found.key) : null;
}

/**
 * Dialog to record the keys and choose the action of one shortcut.
 * With `title` (a touch gesture) there are no keys, only the action.
 */
class ShortcutDialog {
    constructor(owner, shortcut, onSave, others, title = null) {
        this._withKeys = !title;
        this._owner = owner;
        this._settings = owner._settings;
        this._others = others;
        this._accel = shortcut?.accel ?? '';
        this._recording = false;

        // action choices: built-in, app, command, actions of other extensions
        this._choices = [
            ...BUILTIN_SHORTCUT_ACTIONS.map(a => ({kind: 'value', value: a.id, label: _(a.label)})),
            {kind: 'app', label: _('Open an app')},
            {kind: 'command', label: _('Run a command')},
            ...owner._offered.shortcutChoices.map(c => ({kind: 'value', value: c.value, label: `${c.label} (${c.provider})`})),
        ];
        const stored = shortcut?.action ?? BUILTIN_SHORTCUT_ACTIONS[0].id;
        const parsed = parseShortcutAction(stored);
        if ((parsed?.type === 'provider' || parsed?.type === 'provider-step') && !this._choices.some(c => c.value === stored))
            this._choices.push({kind: 'value', value: stored, label: owner.label(stored)});

        this.dialog = new Adw.Dialog({
            title: title ?? (shortcut ? _('Change shortcut') : _('Add shortcut')),
            content_width: 480,
        });
        const header = new Adw.HeaderBar({show_start_title_buttons: false, show_end_title_buttons: false});
        const cancel = new Gtk.Button({label: _('Cancel')});
        cancel.connect('clicked', () => this.dialog.close());
        header.pack_start(cancel);
        this._save = new Gtk.Button({label: _('Save'), css_classes: ['suggested-action']});
        this._save.connect('clicked', () => {
            onSave({accel: this._accel, action: this._value()});
            this.dialog.close();
        });
        header.pack_end(this._save);

        const group = new Adw.PreferencesGroup();
        this._keysLabel = new Gtk.ShortcutLabel({
            accelerator: this._accel, disabled_text: _('None'), valign: Gtk.Align.CENTER,
        });
        this._keysRow = new Adw.ActionRow({title: _('Keys'), activatable: true});
        this._keysRow.add_suffix(this._keysLabel);
        this._keysRow.connect('activated', () => this._record(!this._recording));
        if (this._withKeys)
            group.add(this._keysRow);

        this._actionRow = new Adw.ComboRow({
            title: _('Action'),
            model: Gtk.StringList.new(this._choices.map(c => c.label)),
        });
        group.add(this._actionRow);

        // a stored app that is not installed (any more) stays selectable: saving must not swap it
        const apps = [...owner.apps];
        if (parsed?.type === 'app' && !apps.some(a => a.id === parsed.appId))
            apps.push({id: parsed.appId, name: format(_('%s (not installed)'), parsed.appId)});
        this._appList = apps;
        this._appRow = new Adw.ComboRow({
            title: _('App'),
            model: Gtk.StringList.new(apps.map(a => a.name)),
            enable_search: true,
            expression: new Gtk.PropertyExpression(Gtk.StringObject, null, 'string'),
        });
        this._commandRow = new Adw.EntryRow({title: _('Command')});
        this._group = group;

        // preselect the stored action
        if (parsed?.type === 'app') {
            this._actionRow.selected = this._choices.findIndex(c => c.kind === 'app');
            this._appRow.selected = Math.max(apps.findIndex(a => a.id === parsed.appId), 0);
        } else if (parsed?.type === 'command') {
            this._actionRow.selected = this._choices.findIndex(c => c.kind === 'command');
            this._commandRow.text = parsed.command;
        } else {
            this._actionRow.selected = Math.max(this._choices.findIndex(c => c.value === stored), 0);
        }
        this._actionRow.connect('notify::selected', () => this._update());
        this._appRow.connect('notify::selected', () => this._update());
        this._commandRow.connect('changed', () => this._update());

        const page = new Adw.PreferencesPage();
        page.add(group);
        const view = new Adw.ToolbarView({content: page});
        view.add_top_bar(header);
        this.dialog.child = view;

        const keys = new Gtk.EventControllerKey({propagation_phase: Gtk.PropagationPhase.CAPTURE});
        keys.connect('key-pressed', (_c, keyval, keycode, state) => this._key(keyval, keycode, state));
        this.dialog.add_controller(keys);
        this.dialog.connect('closed', () => this._record(false));
        this._update();
        this._recordFirst = this._withKeys && !shortcut;
    }

    present(parent) {
        this.dialog.present(parent);
        if (this._recordFirst)
            this._record(true);     // after present: needs the window to keep GNOME's shortcuts away
    }

    _choice() {
        return this._choices[this._actionRow.selected];
    }

    _value() {
        const choice = this._choice();
        if (choice?.kind === 'app') {
            const app = this._appList[this._appRow.selected];
            return app ? APP_PREFIX + app.id : '';
        }
        if (choice?.kind === 'command')
            return COMMAND_PREFIX + this._commandRow.text.trim();
        return choice?.value ?? '';
    }

    /** Recording: the next key combination becomes the shortcut. */
    _record(on) {
        if (!this._withKeys)
            return;
        this._recording = on;
        this._hint = null;
        // let combinations through that GNOME (or Quick Actions) would act on otherwise
        const surface = this.dialog.get_root()?.get_surface();
        if (surface instanceof Gdk.Toplevel) {
            if (on)
                surface.inhibit_system_shortcuts(null);
            else
                surface.restore_system_shortcuts();
        }
        this._update();
    }

    _key(keyval, keycode, state) {
        if (!this._recording)
            return false;
        const mask = state & Gtk.accelerator_get_default_mod_mask();
        if (keyval === Gdk.KEY_Escape && mask === 0) {
            this._record(false);
            return true;
        }
        if (MODIFIER_KEYS.has(keyval))
            return true;
        const key = Gdk.keyval_to_lower(keyval);
        // Shift alone does not count: Shift+A is just a capital A and would be taken from typing
        if ((mask === 0 || mask === Gdk.ModifierType.SHIFT_MASK) && (Gdk.keyval_to_unicode(key) !== 0 || key === Gdk.KEY_BackSpace || key === Gdk.KEY_Tab)) {
            this._hint = _('Use Super, Ctrl or Alt (alone or with Shift) with this key');
            this._update();
            return true;
        }
        this._accel = Gtk.accelerator_name_with_keycode(null, key, keycode, mask);
        this._keysLabel.accelerator = this._accel;
        this._record(false);
        return true;
    }

    _show(row, on) {
        if (on && !row.get_parent())
            this._group.add(row);
        else if (!on && row.get_parent())
            this._group.remove(row);
    }

    _update() {
        const choice = this._choice();
        // shown by adding them: a hidden combo row in a dialog breaks the window (libadwaita 1.8)
        this._show(this._appRow, choice?.kind === 'app');
        this._show(this._commandRow, choice?.kind === 'command');

        const key = normalizeAccel(this._accel);
        const twin = key ? this._others.find(s => normalizeAccel(s.accel) === key) : null;
        let subtitle;
        if (this._recording)
            subtitle = this._hint ?? _('Press the new keys – Esc cancels');
        else if (twin)
            subtitle = _('Already used for: %s').replace('%s', () => this._owner.label(twin.action));
        else if (key) {
            const gnome = gnomeUse(this._settings, this._accel, gnomeBindings());
            subtitle = gnome ? _('Instead of GNOME: %s').replace('%s', () => gnome) : '';
        } else
            subtitle = _('Click to record the keys');
        this._keysRow.subtitle = GLib.markup_escape_text(subtitle, -1);

        const keysOk = !this._withKeys || (Boolean(key) && !twin);
        this._save.sensitive = !this._recording && keysOk && parseShortcutAction(this._value()) !== null;
    }
}

/** Fills the "Keyboard shortcuts" group. offered: {shortcutChoices: [...]} from providers. */
export class ShortcutList {
    constructor(window, settings, offered) {
        this._window = window;
        this._settings = settings;
        this._offered = offered;
        this._apps = null;
        this._rows = [];
        this._touchRows = [];
        this.group = new Adw.PreferencesGroup({
            title: _('Keyboard shortcuts'),
            description: _('If GNOME uses the same keys, Quick Actions takes them over while it is on and gives them back afterwards.'),
        });
        this._addRow = new Adw.ButtonRow({title: _('Add shortcut'), start_icon_name: iconName('list-add-symbolic')});
        this._addRow.connect('activated', () => this._edit(null));
        this.group.add(this._addRow);
        const id = settings.connect('changed::shortcuts', () => this.refresh());
        this.group.connect('destroy', () => settings.disconnect(id));
        this.refresh();
    }

    get apps() {
        this._apps ??= installedApps();
        return this._apps;
    }

    /** Title for a stored action. */
    label(value) {
        const action = parseShortcutAction(value);
        switch (action?.type) {
        case 'builtin':
            return _(builtinShortcutLabel(action.id));
        case 'app': {
            const name = this.apps.find(a => a.id === action.appId)?.name ?? action.appId;
            return _('Open %s').replace('%s', () => name);
        }
        case 'command':
            return _('Run %s').replace('%s', () => action.command);
        case 'provider':
        case 'provider-step': {
            const choice = this._offered.shortcutChoices.find(c => c.value === value);
            return choice ? `${choice.label} (${choice.provider})`
                : _('%s (not available)').replace('%s', () => `${action.id} – ${action.provider}`);
        }
        }
        return value;
    }

    refresh() {
        this._touchRows.forEach(r => r.refresh());
        this._rows.forEach(r => this.group.remove(r));
        this._rows = [];
        const bindings = gnomeBindings();
        const list = readList(this._settings);
        list.forEach((shortcut, index) => {
            const gnome = gnomeUse(this._settings, shortcut.accel, bindings);
            const row = new Adw.ActionRow({
                title: GLib.markup_escape_text(this.label(shortcut.action), -1),
                subtitle: gnome ? GLib.markup_escape_text(_('Instead of GNOME: %s').replace('%s', () => gnome), -1) : '',
                activatable: true,
            });
            row.add_suffix(new Gtk.ShortcutLabel({accelerator: shortcut.accel, valign: Gtk.Align.CENTER}));
            const remove = new Gtk.Button({
                icon_name: iconName('user-trash-symbolic'), valign: Gtk.Align.CENTER, css_classes: ['flat'],
                tooltip_text: _('Remove'),
            });
            remove.connect('clicked', () => writeList(this._settings, list.filter((_s, i) => i !== index)));
            row.add_suffix(remove);
            row.connect('activated', () => this._edit(index));
            this.group.remove(this._addRow);
            this.group.add(row);
            this.group.add(this._addRow);
            this._rows.push(row);
        });
    }

    /** Row for a tap or hold (string setting `key`); kept up to date with the offered actions. */
    touchRow(key, title) {
        const row = new Adw.ActionRow({title, activatable: true});
        const clear = new Gtk.Button({
            icon_name: iconName('edit-clear-symbolic'), valign: Gtk.Align.CENTER, css_classes: ['flat'],
            tooltip_text: _('Remove'),
        });
        clear.connect('clicked', () => this._settings.set_string(key, ''));
        row.add_suffix(clear);
        row.add_suffix(new Gtk.Image({icon_name: iconName('go-next-symbolic')}));
        row.refresh = () => {
            const value = this._settings.get_string(key);
            const set = parseShortcutAction(value) !== null;
            row.subtitle = GLib.markup_escape_text(set ? this.label(value) : _('Nothing'), -1);
            clear.visible = set;
        };
        row.connect('activated', () => {
            const value = this._settings.get_string(key);
            const current = parseShortcutAction(value) ? {accel: '', action: value} : null;
            new ShortcutDialog(this, current, ({action}) => this._settings.set_string(key, action), [], title)
                .present(this._window);
        });
        const id = this._settings.connect(`changed::${key}`, () => row.refresh());
        row.connect('destroy', () => this._settings.disconnect(id));
        this._touchRows.push(row);
        row.refresh();
        return row;
    }

    _edit(index) {
        const list = readList(this._settings);
        new ShortcutDialog(this, list[index] ?? null, shortcut => {
            if (index === null)
                list.push(shortcut);
            else
                list[index] = shortcut;
            writeList(this._settings, list);
        }, list.filter((_s, i) => i !== index)).present(this._window);
    }
}
