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
- Planned next: `activate` actions in Media Deck (play/pause, next where the music plays),
  Home Bar scenes and Quick Run's popup as shortcut actions; tap/hold gestures (media: play/pause, next/previous track where the music
  plays), Home Bar actions (dim lights, scenes), custom commands.
