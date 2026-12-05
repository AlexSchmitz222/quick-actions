<img src="docs/logo.svg" alt="" width="96" align="right">

# Quick Actions

A GNOME Shell extension for keyboard shortcuts and touchpad gestures in one place. Shortcuts
open GNOME's screenshot UI (Super+Shift+S, as on Windows), lock the screen, start apps or
commands; three- and four-finger swipes switch workspaces, open the overview and app grid,
change the volume or the screen brightness; taps and holds with three or four fingers run
any action a shortcut can. The volume swipe follows the music – together with
[Media Deck](https://github.com/AlexSchmitz222/media-deck) it changes the volume of the
device Spotify Connect or Home Bar plays on. Other extensions can offer further actions over
D-Bus.

![Preferences](docs/preferences.png "Preferences")

## Features

- Keyboard shortcuts: screenshot (choose area, screen or window), screenshot of the whole
  screen or the active window, screen recording, lock screen, overview, app grid, open an app,
  run a command, and actions of other extensions
- Super+Shift+S opens the screenshot UI out of the box
- One place for shortcuts: when GNOME uses the same keys, Quick Actions takes them over while
  it is on and gives them back when it is turned off; the preferences show what GNOME used
  them for
- Four swipes to assign: three and four fingers, each left/right and up/down
- Tap and hold with three or four fingers: any action a shortcut can run (screenshot, app,
  command, play/pause with Media Deck, a Home Bar scene …)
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

Requires GNOME Shell 50. Quick Actions is not published on extensions.gnome.org.
It replaces Touchpad Gesture Customization – do not run both, they react to the same swipes.

### From a release ZIP

Download the newest ZIP from [`releases/`](releases/) (or clone the repository) and run:

```bash
gnome-extensions install --force releases/quick-actions@alexschmitz222.github.io-v0.3.0.shell-extension.zip
gnome-extensions disable touchpad-gesture-customization@coooolapps.com   # if you used it
```

Log out and back in (on Wayland GNOME Shell cannot be restarted in place), then:

```bash
gnome-extensions enable quick-actions@alexschmitz222.github.io
```

### From source

```bash
git clone https://github.com/AlexSchmitz222/quick-actions.git
cd quick-actions
npm install            # once, for the linter used by the tests
tools/build.sh install # test, pack into dist/ and install for this user
```

Then log out and back in and enable it as above.

## Usage

Open the preferences (Extensions app → Quick Actions).

**Keyboard shortcuts:** *Add shortcut* asks for the keys right away – press the combination
(Esc cancels), then choose the action. Keys that type text need at least one of Super, Ctrl,
Alt or Shift; keys like Print or F1 … F12 work alone. With Media Deck the actions include
play or pause, next and previous track and its pop-up – for the player in the panel, also
when it plays on another device. The first time GNOME asks whether the
Extensions app may inhibit shortcuts while recording – allow it, otherwise combinations GNOME
already uses run instead of being recorded. Click a shortcut to change it.

Actions of other extensions that change a value (e.g. the brightness of a room in Home Bar)
can be put on keys too, as a step of 10 % up or down.

**Swipes:** pick an action for each swipe.
The defaults: three fingers left/right switch workspaces, up/down open the overview; four
fingers left/right change the brightness, up/down the volume. When Touchpad Gesture
Customization was installed, its gestures are taken over once instead (those without an
equivalent here are left at the default and listed in the log).

**Tap and hold:** below the swipes of each finger count. Click a row to choose the action,
the clear button removes it. A *tap* means letting the fingers rest for a moment (about a
quarter of a second) and lifting them; a quicker tap stays a click, as before (three fingers:
middle click). *Hold* fires when the fingers stay still for half a second. Moving the fingers
turns either into a swipe.

## Data and privacy

Quick Actions works only locally. It reads touchpad gestures and its own key combinations in
GNOME Shell and talks to other extensions over the session D-Bus. Taking over a GNOME
shortcut changes GNOME's own keyboard settings until the extension is turned off. It sends nothing over the network and stores nothing
besides its settings.

## Known limitations

- Workspaces can only be switched with left/right swipes and the overview only opened with
  up/down swipes, following GNOME's layout.
- To use other finger counts for workspaces and the overview, the extension swaps the touchpad
  part of GNOME's own swipe handling (as Touchpad Gesture Customization does). These are
  private parts of GNOME Shell, checked for GNOME 50; if one is missing, it is left as it is
  and a warning is logged.
- Window switching and pinch gestures of Touchpad Gesture Customization are not part of
  this version.
- Quick taps with three or four fingers cannot be used: libinput turns them into clicks (or
  nothing, with four fingers) before GNOME sees a gesture. Taps here are short rests.
- Taps and holds rely on libinput's hold gesture; the nested test shell has no touchpad, so
  they were checked there only with the development hook.
- Single keys cannot be remapped (e.g. Caps Lock → Ctrl); that is not possible from an
  extension under Wayland.
- GNOME's own custom shortcuts (Settings → Keyboard → Custom Shortcuts) are not taken over;
  a combination used there cannot be grabbed and is logged.
- Tested on GNOME Shell 50 only.

## Translating

To add a language, copy `po/quick-actions@alexschmitz222.github.io.pot` to
`po/<language>.po` (e.g. `po/fr.po`), translate it with Poedit or a text editor, add its native
name to `LANGUAGE_NAMES` in `extension/gnome/language.js` and run `tools/build.sh`.
`tools/build.sh test` checks that every translation is complete.

## Development

```
extension/
  core/      gesture slots, swipe recognition, taps and holds, value changes, shortcuts and accelerators,
             the Actions1 protocol and the settings import – plain ES modules without GNOME
             imports, tested with node
  gnome/     GNOME adapters: touchpad events (swipes, holds), GNOME's swipe trackers, volume/brightness,
             key grabs and GNOME's shortcuts, D-Bus providers, preferences
tests/       node tests for core/; tests/gnome/ gjs tests of the preferences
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
swipes and shortcuts are taken over.

## License

GPL-2.0-or-later, see [LICENSE](LICENSE). Written from scratch; the approach to GNOME's swipe
trackers follows Touchpad Gesture Customization and gnome-gesture-improvements.

The logo (`docs/logo.svg`) uses the icon "gesture-tap" from [Material Design Icons](https://pictogrammers.com/library/mdi/) by Pictogrammers, Apache-2.0. The other icons in `extension/icons/` (gear, volume, add, trash, …) are Material Design Icons as well; each SVG names its source.
