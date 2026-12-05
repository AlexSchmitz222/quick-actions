# Hacking on Quick Actions

## Layout

| Path | What lives there | May import GNOME? |
|---|---|---|
| `extension/core/gestures.js` | Gesture slots, built-in actions, `SwipeRecognizer`, value changes | **No** |
| `extension/core/shortcuts.js` | Shortcut actions, accelerators, conflicts with GNOME's shortcuts | **No** |
| `extension/core/taps.js` | Tap and hold slots, `TouchRecognizer` | **No** |
| `extension/core/actions.js` | Actions1 protocol helpers, import from Touchpad Gesture Customization | **No** |
| `extension/gnome/touchpad.js` | `FingerSwipe`: Clutter touchpad events → begin/update/end | Yes |
| `extension/gnome/taps.js` | `TouchGestures`: Clutter hold events → tap/hold actions | Yes |
| `extension/gnome/shellTrackers.js` | GNOME's workspace/overview/app-grid swipes with chosen fingers | Yes |
| `extension/gnome/adjust.js` | Volume, brightness and provider actions along a swipe | Yes |
| `extension/gnome/shortcuts.js` | Grabbing key combinations, running shortcut actions | Yes |
| `extension/gnome/keybindings.js` | GNOME's shortcuts: reading, taking over, giving back | Yes |
| `extension/gnome/providers.js` | Finding and calling Actions1 providers | Yes |
| `extension/gnome/migrate.js` | One-time settings import | Yes |
| `extension/gnome/prefsUi.js` | Preferences window | Yes |
| `extension/gnome/shortcutsUi.js` | Shortcut list and the dialog to record one | Yes |
| `extension/gnome/icons.js` | Bundled MDI icons, resolves GNOME icon names (shared file) | Yes |
| `extension/gnome/prefsCommon.js` | Shared preferences frame: header, pages, language group (shared file) | Yes |
| `extension/gnome/language.js` | System language or the own `.mo` catalog | Yes |
| `extension/gnome/debug.js` | Development only: presses keys on a virtual keyboard | Yes |

## How GNOME's swipes are taken over

GNOME Shell 50 has four `SwipeTracker`s with a touchpad gesture that reacts to any swipe with
three or more fingers: `Main.wm._workspaceAnimation`, `Main.overview`, and inside the overview
`_workspacesDisplay` and `_appDisplay`. `ShellTrackers.apply()` disconnects each tracker's
`_touchpadGesture` from its actor and plugs in a `FingerSwipe` that listens on the same actor
and signal but only for the finger counts assigned to that action (none = off). GNOME's
animations (`_beginTouchpadGesture` …) stay untouched. `restore()` reconnects the originals the
way GNOME connects them. Swipes that change a value listen in the capture phase on the stage,
so GNOME's trackers never see them.

A nested shell gets no touchpad swipes. `QUICK_ACTIONS_DEBUG=volume tools/devshell.sh`
plays a volume swipe after 10 s; real swipes need a real session.

## Taps and holds

libinput has no tap gesture for GNOME: quick taps (under ~180 ms) with one to three fingers
become clicks (tap to click), a quick four-finger tap produces nothing. What reaches GNOME
Shell is libinput's *hold* gesture (`Clutter.EventType.TOUCHPAD_HOLD`): it begins when
three or more fingers rest without moving for ~180 ms, ends when they are lifted and is
cancelled when they move (then a swipe follows). `TouchGestures` (gnome/taps.js) watches
these events in the capture phase on the stage without consuming them, and
`TouchRecognizer` (core/taps.js) decides:

- **tap**: the hold ends (not cancelled) less than `HOLD_MS` (500 ms) after it began
- **hold**: a timer started at the begin fires after `HOLD_MS` while the fingers still rest;
  lifting them afterwards does nothing

The slots `tap-3`, `hold-3`, `tap-4`, `hold-4` store an action in the shortcut notation (or
`''`) and run through `Shortcuts.run()`. In the preferences each finger group has a row per
slot; it opens the shortcut dialog without the keys row.

A nested shell gets no touchpad events; `QUICK_ACTIONS_DEBUG=tap-3 tools/devshell.sh` runs
what `tap-3` is assigned after 10 s.

## Keyboard shortcuts

The setting `shortcuts` (`a(ss)`) holds pairs of accelerator and action. Each combination is
grabbed with `global.display.grab_accelerator()` and allowed in the normal, overview and popup
modes – the way GNOME grabs keys for gnome-settings-daemon. A combination can only be grabbed
once, so `TakenOver` (gnome/keybindings.js) first removes it from GNOME's keybinding schemas
(shell, wm, mutter, media keys), remembers each removal in `freed-bindings`
(`schema|key|accelerator`) and puts it back when the shortcut changes or the extension is
disabled; a leftover entry after a crash is put back on the next start. gnome-settings-daemon
lets go of a removed media key only a moment later, so failed grabs are retried once after a
second.

While the preferences record keys they inhibit the compositor's shortcuts
(`Gdk.Toplevel.inhibit_system_shortcuts`), so combinations GNOME or Quick Actions already use
reach the dialog. Note: a hidden `Adw.ComboRow` inside an `Adw.Dialog` makes the whole
window disappear (libadwaita 1.8) – optional rows are added and removed instead.

`QUICK_ACTIONS_DEBUG='press:<Shift><Super>s' tools/devshell.sh` presses a combination on a
virtual keyboard after 10 s and logs whether the screenshot UI or the overview opened;
`QUICK_ACTIONS_DEBUG=<action>` (e.g. `lock`) runs a shortcut action directly.

## Actions1: actions for other extensions

Any extension can offer actions. It owns a bus name `io.github.alexschmitz222.Actions.<Name>`
(`<Name>`: letters, digits, `_`) on the session bus and exports on its own object path
`/io/github/alexschmitz222/Actions/<Name>` – all extensions share GNOME Shell's bus connection,
where a path can be exported only once and every bus name leads to the same connection:

```xml
<interface name="io.github.alexschmitz222.Actions1">
  <method name="ListActions">
    <arg name="actions" type="a(sss)" direction="out"/>   <!-- id, kind, label -->
  </method>
  <method name="Adjust">
    <arg name="id" type="s" direction="in"/>
    <arg name="delta" type="d" direction="in"/>             <!-- part of the full range, -1..1 -->
    <arg name="handled" type="b" direction="out"/>
  </method>
  <method name="Activate">
    <arg name="id" type="s" direction="in"/>
    <arg name="handled" type="b" direction="out"/>
  </method>
  <signal name="ActionsChanged"/>
</interface>
```

- `kind` is `adjust` (a value along a swipe) or `activate` (a single trigger, offered for
  keyboard shortcuts as "Label (Name)"). `label` is shown in the preferences, in the provider's language.
- `Adjust(id, 0)` asks whether the provider would handle the action right now, without
  changing anything. `handled = false` lets the consumer fall back.
- The well-known id `volume` means "volume where the music plays". The built-in volume swipe
  asks providers of `volume` first (Media Deck: only while a player plays on another device)
  and changes this computer's volume otherwise. Other `adjust` actions appear in the
  selection as "Label (Name)" and are stored as `Name/id`.
- Emit `ActionsChanged` when the list or its labels change.
- Providers usually live in the GNOME Shell process; consumers there must call them
  asynchronously (a synchronous call to the own process would block).

- Emit `ActionsChanged` on the provider's own path; consumers tell providers apart by path.
- Make the export optional: if it fails, log it and keep the rest of the extension working.

- Keyboard shortcuts can also take a step of an `adjust` action (`Provider/id@+10` /
  `@-10`, see `core/shortcuts.js`); `volume` is left to the volume keys.

Providers (all use the same generic `gnome/actions.js`):

| Provider | Actions |
|---|---|
| `MediaDeck` | `volume` (adjust); `play-pause`, `next`, `previous`, `open-popup` |
| `HomeBar` | `open-menu`, `room:<area>`, `toggle:<entity>`, `run:<scene/script>`; `room-brightness:<area>`, `brightness:<light>` (adjust) |
| `QuickRun` | `open-popup`, `web-search`, `run-command`, `emoji` |
| `EmojiEverywhere` | `toggle`, `toggle-app` |
| `FrameworkPortAdvisor` | `open-menu` |

## Releases

1. Raise `version-name` in `extension/metadata.json` (SemVer) and add a
   `## [<version>] - <date>` section plus its link to `CHANGELOG.md`.
2. `tools/build.sh release` runs all tests and writes the release ZIP (never overwrites one).
3. Commit as `Release <version>`, tag `v<version>`, then `tools/build.sh install` and log out
   and back in (Wayland).

`tools/build.sh`, `tools/i18n.py`, `tools/check_conventions.py`, `eslint.config.js`,
`.gitignore` and `tests/gnome/prefs_smoke.js` are shared with the author's other extensions
(template: framework-port-advisor); change them there and sync with
`python3 ../framework-port-advisor/tools/check_conventions.py --sync .`.
