# Quick Actions – notes for Claude Code

The general rules for extensions (layout, build script, releases, language, shared files) are
in the user's global CLAUDE.md; this file only adds what is specific to this project.
Development notes are in [HACKING.md](HACKING.md).

## Project-specific notes

- Was called Trackpad Gestures until 0.1.0. One place for the user's shortcuts and gestures:
  prefer an own integration over pointing to GNOME's settings when it fits and works with
  the other extensions (Actions1).
- Replaces Touchpad Gesture Customization (coooolapps) for the user, including the
  three-finger swipes; written from scratch (not a fork), GPL-2.0-or-later.
- Integrations only through the D-Bus interface `io.github.alexschmitz222.Actions1`
  (HACKING.md); never import or call other extensions directly. Media Deck provides `volume`.
- Providers so far: Media Deck, Home Bar, Quick Run, Emoji Everywhere, Framework Port
  Advisor (table in HACKING.md).
- Tap and hold gestures (0.5.0) are built on libinput's hold gesture, because quick taps are
  clicks before GNOME sees them (HACKING.md "Taps and holds"). Not yet checked on the real
  touchpad – the nested shell has none; ask the user how they feel before tuning `HOLD_MS`.
- GitHub: https://github.com/AlexSchmitz222/quick-actions (remote over HTTPS, as the other
  extensions; the user pushes).
- Logo: `docs/logo.svg` (Material Design Icons "gesture-tap", Apache-2.0). No header row –
  Quick Actions has no popup of its own.
- All own icons, including former GNOME theme symbols, are bundled MDI files
  (`extension/icons/<prefix>-<name>-symbolic.svg`), resolved by `gnome/icons.js`; the
  preferences use the shared frame `gnome/prefsCommon.js` (header with logo, name and
  version; "General" first; language last). Both are shared files – see the global
  CLAUDE.md "Einstellungsfenster". Since 0.6.0.
