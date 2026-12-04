# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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

[0.1.0]: https://github.com/AlexSchmitz222/trackpad-gestures/releases/tag/v0.1.0
