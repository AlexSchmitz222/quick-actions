// SPDX-License-Identifier: GPL-2.0-or-later
//
// Quick Actions – content of the preferences window (libadwaita); prefs.js is the entry
// point. Kept apart so tests/gnome/prefs_smoke.js can build it without GNOME Shell.

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {_} from '../core/i18n.js';
import {BUILTIN_ACTIONS, FINGERS, HORIZONTAL, SLOTS, allowedIn} from '../core/gestures.js';
import {parseProviderAction, swipeChoices} from '../core/actions.js';
import {shortcutChoices} from '../core/shortcuts.js';
import {HOLD_MS} from '../core/taps.js';
import {LANGUAGE_NAMES, applyLanguage, availableLanguages} from './language.js';
import {oldExtensionEnabled} from './migrate.js';
import {Providers} from './providers.js';
import {ShortcutList} from './shortcutsUi.js';

/** Choices for a slot: fitting built-in actions, provider actions, and the stored value. */
function slotChoices(orientation, providerChoices, stored) {
    const choices = BUILTIN_ACTIONS.filter(a => allowedIn(a.id, orientation))
        .map(a => ({value: a.id, label: _(a.label)}));
    providerChoices.forEach(c => choices.push({value: c.value, label: `${c.label} (${c.provider})`}));
    if (!choices.some(c => c.value === stored) && parseProviderAction(stored)) {
        const {provider, id} = parseProviderAction(stored);
        choices.push({value: stored, label: _('%s (not available)').replace('%s', () => `${id} – ${provider}`)});
    }
    return choices;
}

/** A combo row bound to a string setting, whose choices can be refreshed. */
class ChoiceRow {
    constructor(settings, key, title, choicesFor) {
        this._settings = settings;
        this._key = key;
        this._choicesFor = choicesFor;
        this._updating = false;
        this.row = new Adw.ComboRow({title});
        this.row.connect('notify::selected', () => {
            if (this._updating)
                return;
            const choice = this._choices[this.row.selected];
            if (choice && choice.value !== settings.get_string(key))
                settings.set_string(key, choice.value);
        });
        settings.connect(`changed::${key}`, () => this.refresh());
        this.refresh();
    }

    refresh() {
        this._updating = true;
        const stored = this._settings.get_string(this._key);
        this._choices = this._choicesFor(stored);
        this.row.model = Gtk.StringList.new(this._choices.map(c => c.label));
        this.row.selected = Math.max(this._choices.findIndex(c => c.value === stored), 0);
        this._updating = false;
    }
}

/**
 * Fills the preferences window.
 * @param {object} ext  the ExtensionPreferences, or a stand-in with path, metadata and gettext (tests)
 */
export function buildPreferences(window, settings, ext) {
    applyLanguage(ext, settings.get_string('language'));
    window.set_default_size(600, 760);
    const page = new Adw.PreferencesPage({title: _('Actions'), icon_name: 'input-keyboard-symbolic'});
    window.add(page);

    if (oldExtensionEnabled()) {
        const warning = new Adw.PreferencesGroup();
        warning.add(new Adw.ActionRow({
            title: _('Touchpad Gesture Customization is still on'),
            subtitle: _('Both extensions react to the same swipes. Turn it off in the Extensions app.'),
            icon_name: 'dialog-warning-symbolic',
        }));
        page.add(warning);
    }

    // actions of other extensions appear once they answer (D-Bus, asynchronously)
    const offered = {choices: [], shortcutChoices: []};     // choices from providers
    const rows = [];
    let shortcuts = null;
    let providers = null;
    try {
        providers = new Providers(() => {
            offered.choices = swipeChoices(providers.actions);
            offered.shortcutChoices = shortcutChoices(providers.actions);
            rows.forEach(r => r.refresh());
            shortcuts?.refresh();
        });
        window.connect('close-request', () => {
            providers?.destroy();
            providers = null;
            return false;
        });
    } catch (e) {
        console.warn(`[quick-actions] no session bus, only built-in actions: ${e.message}`);
    }

    shortcuts = new ShortcutList(window, settings, offered);
    page.add(shortcuts.group);

    const groupTitles = {3: _('Three fingers'), 4: _('Four fingers')};
    const touchTitles = {
        3: [_('Tap with three fingers'), _('Hold three fingers')],
        4: [_('Tap with four fingers'), _('Hold four fingers')],
    };
    const seconds = (HOLD_MS / 1000).toLocaleString();
    for (const fingers of FINGERS) {
        const group = new Adw.PreferencesGroup({
            title: groupTitles[fingers],
            description: fingers === FINGERS[0]
                ? _('Tap: let the fingers rest for a moment, then lift them – a quick tap stays a click. Hold: keep them still for %s s.').replace('%s', () => seconds)
                : '',
        });
        for (const slot of SLOTS.filter(s => s.fingers === fingers)) {
            const title = slot.orientation === HORIZONTAL ? _('Swipe left or right') : _('Swipe up or down');
            const row = new ChoiceRow(settings, slot.key, title,
                stored => slotChoices(slot.orientation, offered.choices, stored));
            rows.push(row);
            group.add(row.row);
        }
        const [tapTitle, holdTitle] = touchTitles[fingers];
        group.add(shortcuts.touchRow(`tap-${fingers}`, tapTitle));
        group.add(shortcuts.touchRow(`hold-${fingers}`, holdTitle));
        page.add(group);
    }

    const adjust = new Adw.PreferencesGroup({
        title: _('Volume and brightness'),
        description: _('The volume swipe changes the volume where the music plays: with Media Deck also on another device, e.g. via Spotify Connect.'),
    });
    const speed = new Adw.SpinRow({
        title: _('Speed'),
        subtitle: _('1: one swipe across the touchpad covers the whole range'),
        digits: 2,
        adjustment: new Gtk.Adjustment({lower: 0.25, upper: 4, step_increment: 0.25, page_increment: 1}),
    });
    settings.bind('adjust-speed', speed, 'value', 0);
    adjust.add(speed);
    const invert = new Adw.SwitchRow({
        title: _('Reverse direction'),
        subtitle: _('Off: up and right make it louder or brighter'),
    });
    settings.bind('invert-adjust', invert, 'active', 0);
    adjust.add(invert);
    page.add(adjust);

    const language = new Adw.PreferencesGroup({title: _('Language')});
    const languageRow = new ChoiceRow(settings, 'language', _('Language'), () => [
        {value: '', label: _('System language')},
        ...availableLanguages(ext).map(code => ({value: code, label: LANGUAGE_NAMES[code] ?? code})),
    ]);
    languageRow.row.subtitle = _('Applies when the window is opened again');
    language.add(languageRow.row);
    page.add(language);
}
