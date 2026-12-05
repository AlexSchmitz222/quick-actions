# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.6.3] - 2026-12-05

### Fixed

- Giving GNOME's shortcuts back (every screen lock, and when a shortcut is removed) no
  longer leaves them as explicit values: a key that returns to GNOME's default is reset,
  and nothing is written when nothing changes. GNOME Settings no longer shows them as
  customised.
- The preferences disconnect their settings handlers when the window closes (they could
  update rows of a closed window).

### Changed

- CHANGELOG: link references for 0.5.0 to 0.6.2; HACKING.md lists all files of `gnome/`.

## [0.6.2] - 2026-12-05

### Fixed

- Changing a shortcut or tap/hold no longer swaps its action silently when the stored one is
  not available at the moment: an action of an extension that is not running (also the
  stepped brightness ones) and an app that is not installed stay selected.
- Shift plus a letter or digit is no longer accepted as a shortcut: it would take capital
  letters away from typing.
- A volume swipe that starts while the previous one still waits for an answer is no longer
  finished early (its changes were lost).
- The hold time is formatted in the chosen language.
- README: the install example names the current release.

## [0.6.1] - 2026-12-05

### Fixed

- The test for the tap and hold rows checks for the bundled icon itself.
- An unused bundled icon was removed.
- Shared preferences frame: the icons folder is added to GTK's icon theme only once per
  preferences process, the language choice disconnects from the settings when the window
  closes, and a stored language that is not bundled stays visible instead of being reset.
- Icons that are not bundled fall back to the theme's generic icons again.

## [0.6.0] - 2026-12-05

### Changed

- All icons the extension shows itself – including those that came from GNOME's icon theme
  before (gear, volume, add, trash, …) – are Material Design Icons by Pictogrammers, bundled
  in `extension/icons/`, so they look the same on every desktop theme. App and file icons
  stay the theme's.
- The preferences are built like those of the author's other extensions: every page starts
  with the logo and the name and version of the extension; the first page is "General" and
  ends with the language setting.

## [0.5.0] - 2026-12-04

### Added

- Tap and hold with three or four fingers: each can run any action a keyboard shortcut can
  (screenshot, app, command, actions of other extensions). A tap is a short rest of the
  fingers – quick taps stay clicks; a hold fires after half a second.

## [0.4.0] - 2026-12-04

### Added

- Keyboard shortcuts for steps of other extensions' adjust actions: up or down by 10 %, e.g.
  "Brightness in Living room: up" from Home Bar (stored as `Provider/id@+10`).
- More actions from the author's other extensions: Home Bar (menu, rooms, favorites, scenes,
  scripts, brightness – also as swipes), Quick Run (popup, web search, shell, emoji), Emoji
  Everywhere (on/off, on/off in the active app), Framework Port Advisor (show the advisor).

## [0.3.0] - 2026-12-04

### Changed

- Actions1 providers export on their own object path
  (`/io/github/alexschmitz222/Actions/<Name>`), because all extensions share GNOME Shell's
  bus connection and one path can be exported only once. Needs Media Deck 0.7.0 or newer.

### Added

- Media Deck's play/pause, next, previous and pop-up actions can be put on shortcuts.

## [0.2.0] - 2026-12-04

### Added

- Keyboard shortcuts: screenshot UI, screenshot of the screen or the active window, screen
  recording, lock screen, overview, app grid, open an app, run a command, and `activate`
  actions of other extensions (Actions1).
- Super+Shift+S opens the screenshot UI by default.
- GNOME shortcuts with the same keys are taken over while the extension is on and given back
  afterwards; the preferences show what GNOME used them for.
- Development hook to press key combinations in the test shell.

### Changed

- Renamed from Trackpad Gestures to Quick Actions (uuid
  `quick-actions@alexschmitz222.github.io`, schema `org.gnome.shell.extensions.quick-actions`).
  Settings of 0.1.0 are not carried over.
- The preferences are one page "Actions" with the shortcuts first.

## [0.1.0] - 2026-12-04

### Added

- Three- and four-finger swipes, left/right and up/down, each with a chosen action:
  switch workspaces, overview and app grid, volume, screen brightness, nothing.
- GNOME's own workspace and overview swipes react only to the assigned finger counts.
- Volume where the music plays: providers of the `volume` action (Media Deck) first,
  otherwise this computer's volume.
- D-Bus interface `io.github.alexschmitz222.Actions1` for actions of other extensions.
- One-time import of the gestures of Touchpad Gesture Customization.
- English and German, language selectable in the preferences.

[0.6.3]: https://github.com/AlexSchmitz222/quick-actions/releases/tag/v0.6.3
[0.6.2]: https://github.com/AlexSchmitz222/quick-actions/releases/tag/v0.6.2
[0.6.1]: https://github.com/AlexSchmitz222/quick-actions/releases/tag/v0.6.1
[0.6.0]: https://github.com/AlexSchmitz222/quick-actions/releases/tag/v0.6.0
[0.5.0]: https://github.com/AlexSchmitz222/quick-actions/releases/tag/v0.5.0
[0.4.0]: https://github.com/AlexSchmitz222/quick-actions/releases/tag/v0.4.0
[0.3.0]: https://github.com/AlexSchmitz222/quick-actions/releases/tag/v0.3.0
[0.2.0]: https://github.com/AlexSchmitz222/quick-actions/releases/tag/v0.2.0
[0.1.0]: https://github.com/AlexSchmitz222/quick-actions/releases/tag/v0.1.0
