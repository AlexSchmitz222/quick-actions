# Trackpad Gestures

A GNOME Shell extension that lets you choose what three- and four-finger swipes on the
touchpad do: switch workspaces, open the overview and app grid, change the volume or the
screen brightness. The volume swipe follows the music – together with
[Media Deck](https://github.com/AlexSchmitz222/media-deck) it changes the volume of the
device Spotify Connect or Home Bar plays on. Other extensions can offer further actions over
D-Bus.

![Preferences](docs/preferences.png "Preferences")

## Features

- Four gestures to assign: three and four fingers, each left/right and up/down
- Built-in actions: switch workspaces (left/right), overview and app grid (up/down),
  volume, screen brightness, nothing
- GNOME's own animations for workspaces and the overview, with the finger count you choose
  (GNOME itself reacts to any swipe with three or more fingers)
- Volume where the music plays: asks extensions that offer it (Media Deck) and otherwise
  changes this computer's volume, with GNOME's on-screen display
- Speed and direction of volume and brightness swipes
- Actions of other extensions appear in the selection on their own (D-Bus interface
  `io.github.alexschmitz222.Actions1`, see [HACKING.md](HACKING.md))
- Takes over the gestures of Touchpad Gesture Customization on the first start
- English and German, language selectable independently of the system

## Installation

Requires GNOME Shell 50. Trackpad Gestures is not published on extensions.gnome.org.
It replaces Touchpad Gesture Customization – do not run both, they react to the same swipes.

### From a release ZIP

Download the newest ZIP from [`releases/`](releases/) (or clone the repository) and run:

```bash
gnome-extensions install --force releases/trackpad-gestures@alexschmitz222.github.io-v0.1.0.shell-extension.zip
gnome-extensions disable touchpad-gesture-customization@coooolapps.com   # if you used it
```

Log out and back in (on Wayland GNOME Shell cannot be restarted in place), then:

```bash
gnome-extensions enable trackpad-gestures@alexschmitz222.github.io
```

### From source

```bash
git clone https://github.com/AlexSchmitz222/trackpad-gestures.git
cd trackpad-gestures
npm install            # once, for the linter used by the tests
tools/build.sh install # test, pack into dist/ and install for this user
```

Then log out and back in and enable it as above.

## Usage

Open the preferences (Extensions app → Trackpad Gestures) and pick an action for each swipe.
The defaults: three fingers left/right switch workspaces, up/down open the overview; four
fingers left/right change the brightness, up/down the volume. When Touchpad Gesture
Customization was installed, its gestures are taken over once instead (those without an
equivalent here are left at the default and listed in the log).

## Data and privacy

Trackpad Gestures works only locally. It reads touchpad swipes in GNOME Shell and talks to
other extensions over the session D-Bus. It sends nothing over the network and stores nothing
besides its settings.

## Known limitations

- Workspaces can only be switched with left/right swipes and the overview only opened with
  up/down swipes, following GNOME's layout.
- To use other finger counts for workspaces and the overview, the extension swaps the touchpad
  part of GNOME's own swipe handling (as Touchpad Gesture Customization does). These are
  private parts of GNOME Shell, checked for GNOME 50; if one is missing, it is left as it is
  and a warning is logged.
- Window switching, pinch and tap gestures of Touchpad Gesture Customization are not part of
  this version.
- Tested on GNOME Shell 50 only.

## Translating

To add a language, copy `po/trackpad-gestures@alexschmitz222.github.io.pot` to
`po/<language>.po` (e.g. `po/fr.po`), translate it with Poedit or a text editor, add its native
name to `LANGUAGE_NAMES` in `extension/gnome/language.js` and run `tools/build.sh`.
`tools/build.sh test` checks that every translation is complete.

## Development

```
extension/
  core/      gesture slots, swipe recognition, value changes, the Actions1 protocol and the
             settings import – plain ES modules without GNOME imports, tested with node
  gnome/     GNOME adapters: touchpad events, GNOME's swipe trackers, volume/brightness,
             D-Bus providers, preferences
tests/       node tests for core/; tests/gnome/ gjs smoke test of the preferences
tools/       build, translations, conventions check, test shell
```

```bash
tools/build.sh          # compile schema and translations in place (for a dev symlink)
tools/build.sh test     # node tests, lint, conventions, translations, gjs smoke test
tools/build.sh install  # test, pack and install for this user
tools/build.sh release  # releases/<uuid>-v<version>.shell-extension.zip (bump version-name first)
tools/devshell.sh       # nested, isolated GNOME Shell with Media Deck and a fake player
```

See [HACKING.md](HACKING.md) for the D-Bus interface for other extensions and how GNOME's
swipes are taken over.

## License

GPL-2.0-or-later, see [LICENSE](LICENSE). Written from scratch; the approach to GNOME's swipe
trackers follows Touchpad Gesture Customization and gnome-gesture-improvements.
