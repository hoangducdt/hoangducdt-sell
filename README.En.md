<div align="right">
  <a href="README.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="README.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="README.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# Hoàng Đức Sell

[![CI](https://github.com/hoangducdt/hoangducdt-sell/actions/workflows/ci.yml/badge.svg)](https://github.com/hoangducdt/hoangducdt-sell/actions/workflows/ci.yml)
[![CodeQL](https://github.com/hoangducdt/hoangducdt-sell/actions/workflows/codeql.yml/badge.svg)](https://github.com/hoangducdt/hoangducdt-sell/actions/workflows/codeql.yml)
![License](https://img.shields.io/badge/license-MIT-green)

> A desktop shell for **niri** (Wayland), written in **Quickshell** (plain QML, no C++ plugin). Bar,
dock, panels that slide out from the screen edge, desktop widgets, a lock screen and an SDDM login
screen in one style; everything is set up visually in Settings. The interface is in Vietnamese, with
English and 中文.

Web site: <https://hoangducdt.github.io/hoangducdt-sell/>

![Desktop](docs/screenshots/desktop.jpg)

![Opening the app launcher, the dashboard, the system panel](docs/screenshots/demo.gif)

| Dashboard — Media | Control centre |
| --- | --- |
| ![Dashboard](docs/screenshots/dashboard.jpg) | ![Control centre](docs/screenshots/control-centre.jpg) |
| **Settings — Bar** | **Settings — Dock** |
| ![Bar](docs/screenshots/settings-bar.jpg) | ![Dock](docs/screenshots/settings-dock.jpg) |

## Features

- **Bar**: 6 styles (Floating, Framed, Flat, Glass, Compact, Attached), on any of the 4 edges,
  auto-hide; modules dragged between groups; hovering a module opens its panel; 7 workspace styles
  (pills, pacman, morph…); your own modules (an icon + a command's output); hover the clock for
  other time zones.
- **Dock**: any edge and the same styles as the bar (bar and dock never share an edge — picking the
  other one's edge swaps them), icons magnify on hover, drag to reorder pinned apps, window counts.
- **Panels**: dashboard (overview, media with a spinning disc + equalizer ring, lyrics, system
  equalizer, performance, weather), control centre (brightness, per-app volume, Wi-Fi, Bluetooth,
  notifications), launcher (apps, calculator, commands, clipboard, emoji, recent files, file search across home, quick translate with
  `!`), AI chat (Ollama, Claude Code, Codex CLI, Antigravity CLI), quick tools (notes with checkboxes, timer + Pomodoro,
  QR code), wallpaper picker (images and videos), power menu.
- **Desktop widgets**: clock (several faces), calendar, resources (CPU/GPU/VRAM/RAM/several
  disks/network — each tile its own style, drag to reorder), weather, music, lyrics, visualiser,
  notes, timer, photo.
- **Lock screen + SDDM login screen**: the same widgets as the desktop, arranged in a full-screen
  editor (drag, resize); image/video background; PAM (password, fingerprint via fprintd), locks when idle / before sleep.
- **System**: displays (position, scale, refresh rate; display profiles per set of connected monitors — plugging /
  unplugging a dock turns monitors on/off and lays them out again, switched off in Settings → Displays → "Apply
  profiles when displays are plugged/unplugged"), keyboard/mouse, niri shortcuts (never
  overriding yours), GTK/icon (main + fallback set)/cursor themes with real previews, fonts,
  Plymouth, OSD, hot corners + edge midpoints, screenshots/recording + replay buffer (save the last
  seconds), polkit, Bluetooth agent; quiet hours (Do Not Disturb on a schedule); laptops: keyboard
  backlight, battery charge limit.
- **Game HUD** (`Mod+Shift+F12`): an FPS + GPU/VRAM/CPU/RAM panel while gaming, FPS measured by its own
  Vulkan layer, which recognises Steam and non-Steam games by itself, with no launch option. To leave a program
  out, add it to the list in Settings → Gaming → Game HUD, or set `SELL_FPS=0`. OpenGL games are measured too.
- **Sound effects**: 5 built-in sets (Soft, Glass, Wood, Retro, Bubble) with preview, or your own file
  for each event.
- **Keep it lean**: Settings → General → Features turns off the whole AI assistant, Dashboard, Quick tools and
  Keyboard shortcuts (what is turned off is not created, so it costs no memory); bar modules, widgets, dock,
  OSD… can already be switched on/off item by item.
- **Moving to a new machine**: Settings → General → Saved configs exports the whole config to a file
  `~/sell-config-<date>.json` (the AI API key never goes along; bar modules with commands only when "With commands"
  is chosen); when you import a file that has new commands, the shell lists each command and runs them only if you agree.
- **Notifications & music**: a "Copy code" button when a notification has an OTP / 2FA code; keyboard control of the
  notification history; pick the player when several MPRIS players exist, pin a preferred one; Arch news in the
  System panel when updates are waiting; reminders before calendar events (default 10 minutes), with a button to open the meeting link.
- **Windows & idle**: launcher `#` filters windows (`ws:2`, `app:firefox`), closes / floats / moves them to a workspace;
  arrows at the screen edge when niri columns are off-screen (needs niri newer than 26.04); separate screen-off / sleep / lock timeouts on battery;
  screen-share chip on the bar switches the cast source; fingerprint management in Settings.
- **Network & drives**: OneDrive and Google Drive mounted as folders, files fetched when opened; network data counted per day /
  month with a limit, metered networks, a system proxy, hidden Wi-Fi, random MAC; an early warning when a drive is failing.
- **Everyday help**: dictation into the app in use (`Mod+Alt+V`), a magnifier (`Mod+Alt+Z`), microphone noise suppression, a
  music sleep timer, mirroring one screen to another, a notice when an app crashes, keyboard / mouse / gamepad tests.
- **Colours**: from the wallpaper (matugen), a preset palette or your own; exported to kitty, GTK,
  Qt, niri, starship; your own colour templates for any app (`~/.config/hoangducdt/templates`, with examples for btop, fuzzel, Vesktop, fzf, Alacritty, foot, Ghostty, WezTerm, nvim, pywal).

## Requirements

- **CachyOS or Arch Linux** (the installer uses `pacman`).
- **niri 26.04 or newer**.
- **Quickshell 0.3.2 from the repo** (`sudo pacman -S quickshell`), or `quickshell-git` (AUR, Quickshell's
  main branch): the shell is checked on both builds weekly; the git build may run ahead of the API, and if it
  breaks, go back to the repo build (`sudo pacman -Rdd quickshell-git && sudo pacman -S quickshell`). The
  dotfiles installer lets you choose at install time (`QS_BUILD`).
- **paru** for packages outside the official repos (AUR, e.g. the Lotus input method
  `fcitx5-lotus-bin`). CachyOS: `sudo pacman -S paru`. Without paru those packages are reported as
  not installed.
- Package lists: `packages/required.txt` (required) and `packages/optional.txt` (in groups).

## Installation

On CachyOS / Arch with niri already there. To build the **whole system** from CachyOS "No Desktop",
use [Hoàng Đức Dot](https://github.com/hoangducdt/hoangducdt-dot) instead (a graphical installer that
installs this shell too).

```sh
git clone https://github.com/hoangducdt/hoangducdt-sell ~/.local/share/hoangducdt-sell
~/.local/share/hoangducdt-sell/scripts/install.sh --dry-run   # preview, changes nothing
~/.local/share/hoangducdt-sell/scripts/install.sh
```

`scripts/install.sh` goes through these steps:

| Step | What it does |
| --- | --- |
| Packages | `packages/required.txt` + the chosen groups of `packages/optional.txt`. Repo packages through `pacman`, the rest through `paru` |
| System helpers | only with the `login` or `loginmanager` group: copies `sddm-install`, `plymouth-video`, `nm-dns` (one DNS for every connection) `lan-name` (the wired card's name) `firewall` (the ufw firewall) `autologin` (automatic login) `lid` (closing a laptop's lid), `drives` (data drives mounted at start), `docker-dir` (Docker's data folder), `printers` (adds, renames and removes printers) and `login-ctl` (installs Sell's login manager, turns it on and off) into `/usr/lib/hoangducdt/` (owned by root) and installs the polkit action `org.hoangducdt.sell.policy` |
| CPU power service | computers with a RAPL counter: copies `/usr/lib/hoangducdt/cpu-power` and `hoangducdt-cpu-power.service`, `.socket` (systemd); it runs only while the Game HUD reads it, as a temporary account without rights; `--uninstall` removes all three |
| Link | `~/.config/quickshell/hoangducdt` → the repo; run it with `~/.config/quickshell/hoangducdt/scripts/run.sh` |
| Autostart | writes `~/.config/niri/sell-autostart.kdl`; adds the 6 `include "sell-*.kdl"` lines to `~/.config/niri/config.kdl` (backed up first, checked with `niri validate`, nothing written if it fails) |
| Services | asks, then enables NetworkManager, bluetooth, power-profiles-daemon (NetworkManager is skipped when the machine uses iwd / systemd-networkd, power-profiles-daemon when tlp / auto-cpufreq is installed) |

Optional groups (`scripts/install.sh --list groups`):

| Group | Contents |
| --- | --- |
| `record` | screen recording (wf-recorder, gpu-screen-recorder), recording a region (slurp) |
| `mirror` | mirror one screen onto another (wl-mirror) |
| `disks` | Format drives as NTFS, btrfs, XFS, F2FS |
| `codes` | QR codes / barcodes: make them (zint), scan QR and recognise text in screenshots (zbar, tesseract) |
| `login` | SDDM login screen + Plymouth boot splash in the shell's theme |
| `loginmanager` | Sell's own login manager (experimental, built on the computer: go, gcc, jq) |
| `voice` | speech to text: the AI tab and dictation into apps (whisper.cpp running locally, wtype to type) |
| `input` | Vietnamese input method fcitx5 + Lotus (AUR, needs paru) |
| `look` | GTK / cursor themes shared with the shell |
| `files` | file search in the launcher `@`: plocate (an index, fast; after installing run `sudo updatedb` and enable `plocate-updatedb.timer`) or fd |
| `photos` | file manager: photo dates and lossless JPEG rotation (exiv2, jpegtran) |
| `archives` | file manager: create and extract archives in a sandbox (bubblewrap), open locked 7z / rar (7zip) |
| `pdf` | Sell's PDF viewer (poppler-glib, python-gobject, python-cairo), files are read in a sandbox (bubblewrap) |
| `torrent` | Sell's download manager: torrents and magnet links (libtorrent-rasterbar) |
| `fingerprint` | unlock the screen with a fingerprint, enrol / delete fingers in Settings (fprintd, python-gobject) |
| `onedrive` | OneDrive: files downloaded only when opened, always keep on this device, free up space, a tray icon, a file manager menu (go, fuse3) |
| `gdrive` | Google Drive: the same as OneDrive (same program and packages); Docs / Sheets / Slides open in the browser; sign in from Settings |
| `ed2k` | Sell downloads: eD2k file links (aMule runs in the background) |
| `cliphist` | the old clipboard history: only needed to keep an old history not yet moved to the Sell clipboard store |

Options of `scripts/install.sh`:

| Option | What it does |
| --- | --- |
| `--dry-run` | only prints what it would do |
| `--yes` | never asks (answers "yes" to every question) |
| `--groups a,b` / `all` / `none` | picks the optional groups instead of asking for each |
| `--link-only` | installs no package, only links the shell and makes niri start it |
| `--no-services` | enables no system service |
| `--list required` / `groups` / `<group>` | lists packages |
| `--uninstall` | removes it (see [Uninstall / restore](#uninstall--restore)) |

After installing, log in to niri (or run `~/.config/quickshell/hoangducdt/scripts/run.sh` in a running niri session).

- No include to add by hand: the installer has added all 6 fragments `sell-colors.kdl`,
  `sell-outputs.kdl`, `sell-input.kdl`, `sell-layout.kdl`, `sell-binds.kdl`, `sell-autostart.kdl`.
  If one is missing, the matching Settings page shows an "Add include" button.
- Colours: the shell writes `sell-theme.conf` (kitty), `sell.css` (GTK), `sell-colors.kdl` (niri), a
  Qt palette, and **adds one line** — `include sell-theme.conf` to `kitty.conf`,
  `@import url("sell.css");` to `gtk.css`, a `STARSHIP_CONFIG` line to `config.fish` — only when that
  line is not there yet. Every write goes through `scripts/app-cfg-write.sh`, with a backup. Each one
  can be turned off in Settings (the `appearance.export.*` keys).
- Login / boot screen: install the `login` group (`scripts/install.sh --groups login`), then
  Settings → Login → Edit widgets / Apply. The steps that need root run the helpers in
  `/usr/lib/hoangducdt` through `pkexec` (asks for your password).

### Merging into an existing niri config

The installer does not touch your own config: it only adds 6 `include "sell-*.kdl"` lines at the **end** of
`~/.config/niri/config.kdl` (backed up first, checked with `niri validate`), and the `sell-*.kdl` files start empty.

- **Key bindings:** `sell-binds.kdl` is generated from `niri/sell.kdl` and **skips the keys you already bound**,
  so it does not clash with yours. A key that appears in two included files uses the one in the later file; a
  duplicate key inside a single file makes niri report a config error.
- **Layout, keyboard & mouse, outputs, colors:** the shell writes to `sell-layout.kdl`, `sell-input.kdl`,
  `sell-outputs.kdl`, `sell-colors.kdl` only when you change them in Settings. Do not set the same value in both
  `config.kdl` and a `sell-*.kdl` file: to keep your own value, do not change that section in Settings (or delete
  that line from the `sell-*.kdl` file).
- **Autostart:** `sell-autostart.kdl` starts the shell; if another bar / notifications / lock screen already
  autostarts in `config.kdl`, turn it off so the two do not run at the same time.
- Uninstall: `scripts/install.sh --uninstall` removes the include lines (and the comment line next to them);
  `config.kdl` goes back to how it was.

### Install only the shell from the AUR package (without dot)

The `hoangducdt-sell-bin` package (following releases) carries `sell-files`, `sell-clip`, `sell-get`, `sell-night`, `sell-drive` built on GitHub Actions
for x86_64 and aarch64, so it downloads no `go`; its PKGBUILD is attached to every release on GitHub. The
`hoangducdt-sell-git` package (following `main`) builds those binaries on the machine when packaging (`go` is only a
`makedepends`, removable afterwards). Both put the shell in `/usr/share/hoangducdt-sell`; the required packages are its
dependencies, the optional groups its `optdepends`. The PKGBUILD lives in the repo (`packaging/aur/`, generated by
`node scripts/gen-aur.js`) — until it is published on the AUR, build it by hand:

```sh
git clone https://github.com/hoangducdt/hoangducdt-sell /tmp/sell && cd /tmp/sell/packaging/aur
makepkg -si                 # build + install (pulls in the dependencies)
hoangducdt-sell-setup       # once per user: links ~/.config/quickshell/hoangducdt, autostart in niri, services
hoangducdt-sell-setup --groups onedrive   # (optional) OneDrive: installs fuse3; sell-drive comes with the package
```

The `-bin` package before it is on the AUR: download `PKGBUILD-hoangducdt-sell-bin` from the GitHub release page, save it as
`PKGBUILD` in an empty folder and run `makepkg -si` there (no `go` needed).

It is updated with the system (`paru -Syu` once the package is on the AUR, or `makepkg -si` again). An install from the package has no git,
so "What's new" in Settings → About does not show.

## Keybindings

The shell's keys live in `niri/sell.kdl`; the shell generates `~/.config/niri/sell-binds.kdl` from
it. **Keys you already bound in your niri config are kept** — the shell only takes free keys (or keys
that start a program that is no longer installed). Settings → Shortcuts lists which keys are used,
which were skipped and why.

| Key | Action |
| --- | --- |
| Mod+Space | Launcher (`=` calculator, `>` command, `;` clipboard, `:` emoji, `*` recent files, `@` find files, `#` open windows, `~` wallpapers, `?` web search, `!` quick translate, `+` install packages, `%` calendar & tasks, `&` snippets) |
| Mod+V | Clipboard history |
| Mod+S | System panel (sound, network…) |
| Mod+D | Dashboard |
| Mod+A | Quick actions |
| Mod+I | AI chat |
| Mod+, | Settings |
| Mod+Shift+Return | Wallpaper picker |
| Mod+Shift+Q | Power menu (lock, log out, shut down…) |
| Mod+Alt+V | Dictation: speak, the text is typed into the focused window (Esc or the same key stops) |
| Mod+Shift+N | Toggle Do Not Disturb |
| Mod+Shift+F12 | Toggle the game stats panel (Game HUD) |
| Mod+Ctrl+R | Reload the shell (QML; after an update restart it fully) |
| Mod+/ | Shortcut sheet |
| Mod+Alt+L | Lock the screen |
| Mod+Alt+S | Turn the Orca screen reader on / off |
| Mod+Alt+Z | Magnifier over a frozen picture of the screen |
| Mod+Alt+Return | A terminal in the focused window's folder |
| Print / Ctrl+Print / Alt+Print | Screenshot of a region / the screen / a window |
| Mod+Shift+R / Mod+Alt+R | Screen recording (start/stop) / record a region |
| Mod+Shift+Alt+R | Save the last seconds (replay buffer, Settings → General) |
| Mod+Ctrl+Alt+R | Pause / resume the screen recording (gpu-screen-recorder) |
| Alt+Tab / Alt+Shift+Tab | Window switcher (forward / back) |
| Volume, mic, media, brightness keys | Volume, mute, play/pause, previous/next, brightness (also while locked) |

niri's default config already binds some of the same keys: `Mod+D` (fuzzel), `Mod+V`, `Mod+I`,
`Mod+,`, `Mod+Shift+R`, `Mod+Ctrl+R`, `Print`, `Ctrl+Print`, `Alt+Print`, `Mod+Alt+L` (swaylock). Those stay niri's until you
remove or change the matching line in `~/.config/niri/config.kdl` (`Mod+D` goes to the shell when
fuzzel is not installed). Lock the screen: `Mod+Alt+L` once that swaylock line is gone (always in the power menu,
or `qs -c hoangducdt ipc call lock lock`).

On a machine installed with hoangducdt-dot, its key file also keeps `Mod+Shift+R`, `Mod+,` and `Mod+Ctrl+R` for niri (consume a window into the column, column / window sizes), so start a recording, open Settings and reload the shell from the bar, the system panel or IPC.

## Command line (IPC)

```sh
qs -c hoangducdt ipc show                                  # every command
qs -c hoangducdt ipc call shell settingsPage "Màn hình"    # open a Settings page (by its Vietnamese name)
qs -c hoangducdt ipc call lock lock                        # lock the screen
qs -c hoangducdt ipc call lock edit                        # edit the lock / login screen widgets
qs -c hoangducdt ipc call wallpaper set ~/Pictures/a.jpg
qs -c hoangducdt ipc call config set bar.position '"left"'
qs -c hoangducdt ipc call notifs activateLatest            # also: dismissLatest, copyCode (the newest notification)
qs -c hoangducdt ipc call notifs action 2                  # the newest popup's 2nd button (the number shown on it)
qs -c hoangducdt ipc call media nextPlayer                 # also: prevPlayer, pinPlayer (music players)
qs -c hoangducdt ipc call config set desktop.widgets " $(jq -c '.desktop.widgets' file.json)"   # one argument; a list needs a leading space (qs splits an argument starting with [)
```

## Configuration and data

| Path | Contents |
| --- | --- |
| `~/.config/hoangducdt/config.json` | configuration (reloaded when edited; defaults in `lib/defaults.js`) |
| `~/.local/state/hoangducdt/` | state (wallpaper, AI history…) |
| `~/.local/state/hoangducdt/niri-backups/` | backups of `config.kdl` before each change the shell makes |
| `~/.local/state/hoangducdt/cfg-backups/` | backups of `kitty.conf`, `gtk.css`, `config.fish`, `starship.toml`, the Claude Code config before each change the shell makes |
| `~/.local/state/hoangducdt/template-backups/` | a file at a colour template's output that the shell had not written, backed up before the first overwrite |
| `~/.cache/hoangducdt/` | cache (thumbnails, scaled wallpapers, previews…), safe to delete |
| `~/.config/niri/sell-*.kdl` | the niri fragments the shell generates |

AI provider API keys are kept in the keyring (Secret Service, `gnome-keyring`), never in
`config.json`.

## Updating

```sh
git -C ~/.local/share/hoangducdt-sell pull --ff-only
~/.local/share/hoangducdt-sell/scripts/install.sh   # when a new version needs more packages; safe to re-run
```

The shell reloads by itself when its files change. If you installed the `login` group, run
`scripts/install.sh --groups login` again to refresh the helper copies in `/usr/lib/hoangducdt`.

## Uninstall / restore

```sh
~/.local/share/hoangducdt-sell/scripts/install.sh --uninstall --dry-run   # preview
~/.local/share/hoangducdt-sell/scripts/install.sh --uninstall
```

`--uninstall` removes the `~/.config/quickshell/hoangducdt` link, every `include "sell-*.kdl"` line of
`config.kdl` (backed up + validated) and the lines the shell added to `kitty.conf`, `gtk.css`,
`config.fish`, and deletes the colour-template files it made (not the ones you edited since). It does **not** remove packages and keeps your data in `~/.config/hoangducdt` and
`~/.local/state/hoangducdt`. If you set autologin, the lid, your own DNS or the wired card's name in the shell, it asks before undoing them (needs sudo; `--yes`: undoes them at once).
The automatic Docker jobs (backups, updates, watching) are switched off and removed. If you moved Docker's data folder, the units `var-lib-docker.mount` and `var-lib-containerd.mount` in `/etc/systemd/system` stay so that Docker keeps working; to bring the data back to `/var/lib`, click "Reset to default" in Settings → Docker before uninstalling.
The rest, by hand if you want:

```sh
# login / boot screen (if applied)
sudo bash ~/.local/share/hoangducdt-sell/scripts/sddm-install.sh restore
sudo plymouth-set-default-theme -R bgrt
# the login group's helpers and polkit action
sudo rm -r /usr/lib/hoangducdt /usr/share/polkit-1/actions/org.hoangducdt.sell.policy
# files the shell generated
rm ~/.config/niri/sell-*.kdl ~/.config/kitty/sell-theme.conf ~/.config/gtk-3.0/sell.css ~/.config/gtk-4.0/sell.css
```

To get a config file back as it was before the shell changed it, copy the version you want from
`~/.local/state/hoangducdt/niri-backups/` or `~/.local/state/hoangducdt/cfg-backups/` back in place.

## Troubleshooting

### No bar after logging in

1. Is the shell running: `qs list`. If not, open kitty and run `~/.config/quickshell/hoangducdt/scripts/run.sh` to see the
   errors right in the terminal.
2. Read the log of the latest run: `qs log -c hoangducdt` (add `-f` to follow it).
3. The log reports a Qt version mismatch (Quickshell was built against another Qt than the one
   installed): a machine set up with the dotfiles installer rebuilds quickshell in the background after
   every Qt update (see `journalctl -u hoangducdt-quickshell-rebuild`; the AUR's git build `quickshell-git` is never rebuilt by itself). Still mismatched: rebuild it
   (Settings → About → Steps left, or run it directly). Reinstalling the repo's quickshell package does
   **not** fix it (it is the same build):

   ```sh
   ~/dotfiles/scripts/rebuild-quickshell.sh
   ```

4. `quickshell-git` is installed and the shell broke after updating it: go back to the repo version (see
   [Requirements](#requirements)).
5. niri does not start the shell: check that `~/.config/niri/config.kdl` has
   `include "sell-autostart.kdl"` and that `niri validate` reports no error; if the line is missing,
   run `scripts/install.sh --link-only`.

### Other

- One of the shell's keys does nothing: that key is bound in your own niri config — see Settings →
  Shortcuts.
- A syntax error in `config.json`: the shell sends a notification with the faulty line and shows a
  red banner in Settings (Open file · Reset to defaults — the broken file is kept as
  `config.json.broken-<time>`).
- Restart the shell: Settings → About → Restart, or `qs kill -c hoangducdt; ~/.config/quickshell/hoangducdt/scripts/run.sh -n -d -c hoangducdt` (`Mod+Ctrl+R` only reloads the QML).

## Development

```sh
node --test 'tests/*.test.js'  # pure logic in lib/*.js (runs in both QML and node)
scripts/lint.sh             # qmllint
scripts/dev-nested.sh       # a nested niri in a window, with the shell inside
```

Layout: `shell.qml` (root) · `modules/` (bar, dock, panels, settings, lock, widgets…) · `services/`
(singletons: audio, network, niri, config…) · `components/` · `lib/` (pure logic, tested) ·
`sddm/hoangducdt/` (login theme) · `scripts/` · `packages/`. Code map:
[docs/architecture.md](docs/architecture.En.md); work in progress: [ROADMAP.md](ROADMAP.En.md). How to
contribute: [CONTRIBUTING.En.md](CONTRIBUTING.En.md). Questions:
[Discussions](https://github.com/hoangducdt/hoangducdt-sell/discussions). Reporting a security issue: [SECURITY.En.md](SECURITY.En.md). Code of conduct: [CODE_OF_CONDUCT.En.md](CODE_OF_CONDUCT.En.md). Accessibility: [ACCESSIBILITY.En.md](ACCESSIBILITY.En.md).

## License

MIT — see [LICENSE](LICENSE). Credits: [CREDITS.md](CREDITS.md).
