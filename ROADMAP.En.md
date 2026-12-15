<div align="right">
  <a href="ROADMAP.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="ROADMAP.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="ROADMAP.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# PROJECT ROADMAP — Hoàng Đức Sell (hoangducdt-sell)

> **OPERATING RULES & TOKEN SAVING (MANDATORY FOR AI AGENTS):**
>
> 1. **Status:** `[ ]` = not done / in progress (in sections 1–4). Done and tested → mark `[x]` and **move the line to `docs/DONE.md`** (do not read that file when starting new work); the log lives in `docs/X.Y-*.md`.
> 2. **Minimal-read principle (Strict Context Isolation):** when asked to do item `X.Y`, read **ONLY** the spec file linked at that item (`docs/X.Y-*.md`) and the source files listed inside it. **NEVER** read the whole `docs/` directory or unrelated items. To find another file: look it up in `docs/architecture.md` first.
> 3. **Size limit & splitting rule (Atomic Task Rule):**
>    - Each file in `docs/` serves **one single goal**, at most **<= 120 lines and <= 15KB** (or a scope of **<= 3 code/config files**).
>    - If an item exceeds this threshold while planning or executing, you **MUST stop and split** it into sub-items (`X.Y.1`, `X.Y.2`...) with matching `docs/` files before writing code.
> 4. **Update after finishing:** write progress/technical notes into the matching `docs/X.Y-*.md` file (status `[x] Done`), mark `[x]` and move the line to `docs/DONE.md`. Template for a new item: `docs/_TEMPLATE.md`.
> 5. **Labels `CRITICAL`/`HIGH`/`MEDIUM`/`LOW`** next to an item = severity per `docs/4.3-pre-release-audit.md`; work from high to low.
> 6. **Multi-step / multi-session work:** the item file has a **"▶ LÀM TIẾP TỪ ĐÂY"** section (what is done, what is in progress, running processes, next command) — update it at every commit and before stopping. Do not renumber old items; new work goes into that item's own file. Full general rules: `AGENTS.md`.

---

## 1. Core architecture & installation (Shell / Installer)

- *(done: `docs/DONE.md`)*

## 2. Niri & Wayland Session

- *(no open work — done: `docs/DONE.md`)*

## 3. Quickshell UI (Shell UI & Modules)

- *(done: `docs/DONE.md`; round of 2026-12-09/10 `5.54`–`5.73`, 2026-12-12 `5.74`, 2026-12-14 `5.75`–`5.90`, 2026-12-15 `5.91`–`5.95` (real-run check 2026-12-15; `5.76`, `5.79`, `5.84`, `5.87`, `5.90`, `5.91` need hardware / a newer niri / SDDM, not checked), verified on the real machine 2026-12-09/10)*

## 4. Optimization & pre-release verification

- *(no open work — done: `docs/DONE.md`; tag `v1.0.0` + Release + Discussions: `../hoangducdt-dot/docs/5.9-community-release.En.md`)*

## 5. New features from the Wayland shell survey (2026-12-15)

> 136 items picked from 230 features other Wayland shells have and this shell lacks; 5 independent reviewers (UX · architecture · performance · security · product) each scored 0–5, 25 at most in total. Work from tier A down, in number order within a tier. The item file `docs/6.N-*.md` is created from `docs/_TEMPLATE.md` when work on the item starts, then linked from its line.

### Tier A — do first (17–22 points)

- [ ] `6.1` Auto switch light/dark by time or sunrise/sunset
- [ ] `6.2` Timed Caffeine + auto-enable per app + countdown on chip
- [ ] `6.3` Dock/taskbar highlights button when a window needs attention (urgent) + "ready" notification
- [ ] `6.4` Privacy mode: pause clipboard history recording
- [ ] `6.5` Calendar: ISO week numbers, public holidays by country, lunar calendar, year view
- [ ] `6.6` Full taskbar on the bar
- [ ] `6.7` Quick DND presets: 15 minutes / 1 hour / until morning
- [ ] `6.8` Captive portal Wi-Fi → notification + open browser
- [ ] `6.9` QR to share the current Wi-Fi + view saved passwords
- [ ] `6.10` Open app: jump to it if running, cycle through windows of the same app on repeat
- [ ] `6.11` Currency / exchange rate conversion in the launcher (`100 usd to vnd`)
- [ ] `6.12` dmenu mode: feed a list from stdin into the launcher, return the selection
- [ ] `6.13` Extended power menu: hibernate, hybrid sleep, reboot into UEFI firmware, reboot into a boot entry (BootNext)
- [ ] `6.14` Alarms at specific times, repeating on weekdays, with ringtone
- [ ] `6.15` Export colors to more apps: Firefox/Zen, VSCode, Discord, nvim, WezTerm/Alacritty/Foot/Ghostty, Pywal

### Tier B — worth doing (14–16 points)

- [ ] `6.16` systemd inhibitor chip + list of apps blocking sleep/lock (button to release)
- [ ] `6.17` Lock screen: keyboard layout, Caps, battery indicators
- [ ] `6.18` Detailed network tooltip (SSID, BSSID, frequency, IP, gateway, netmask, signal strength)
- [ ] `6.19` Tray: ignore-list, ordering, custom icons, hide/pin each item, show-passive, overflow
- [ ] `6.20` Notification bell chip on the bar (notification count + DND, right-click to toggle)
- [ ] `6.21` Eye/movement break reminders (20-20-20, stand up, drink water) + break mode covering the screen
- [ ] `6.22` Stopwatch with laps
- [ ] `6.23` Choose multiple default apps: PDF, music, text editing, custom MIME
- [ ] `6.24` Remote calendars via `.ics` URL (Google/Outlook/Nextcloud) with periodic sync, per-source colors
- [ ] `6.25` Scratchpad / drop-down terminal
- [ ] `6.26` Exclude by focused app
- [ ] `6.27` Multi-profile VPN: import WireGuard/OpenVPN, select, system proxy, custom DNS
- [ ] `6.28` Trash: item count, open, empty, restore, auto-empty after N days
- [ ] `6.29` KDE Connect / GSConnect: phone status, battery, paired device list
- [ ] `6.30` Combined quick Accessibility menu + system-wide large text (GTK/Qt text scaling)
- [ ] `6.31` Custom modules returning JSON {text, alt, tooltip, class, percentage}
- [ ] `6.32` Save/restore session: windows + workspaces + launch commands
- [ ] `6.33` System updates run inside the shell (live log) + manage installed software/Flatpak
- [ ] `6.34` Search Unicode characters/symbols/arrows/math by name
- [ ] `6.35` Todo with due dates ("in 5d at 15:00 > task") + priority marks + reminders
- [ ] `6.36` Task progress in notifications (% bar, cancel/pause)
- [ ] `6.37` Disk space chip for multiple paths + disk-full warning
- [ ] `6.38` Sticky windows: window follows across workspaces (PiP, chat)
- [ ] `6.39` Search pacman/AUR/Flatpak packages in the launcher + one-click install
- [ ] `6.40` Auto-clear clipboard history on a schedule/at startup; export/import history
- [ ] `6.41` Memory pressure warning (PSI)

### Tier C — when there is time (10–13 points)

- [ ] `6.42` Generic drawer-style module groups (click or hover to open, open by default)
- [ ] `6.43` Sparklines (line/bar/gauge) on the bar for CPU/RAM/swap/network/custom
- [ ] `6.44` Warning/critical thresholds for chips
- [ ] `6.45` Scroll options for volume/brightness: ceiling >100%, scroll-step, ignored-sinks, reverse direction, show dB, min-brightness
- [ ] `6.46` Chip for quick theme/preset/light-dark switch
- [ ] `6.47` Smart auto-hide bar based on covering windows
- [ ] `6.48` Calendar/tasks in the launcher: view events, search by name, mark tasks done
- [ ] `6.49` Launcher: frequent folders, mounted drives (`down` → Downloads)
- [ ] `6.50` More OSDs: touchpad, power profile, DND, workspace, idle inhibit, airplane
- [ ] `6.51` Type-aware preview (link, color, syntax-highlighted code, file) + pattern actions (URL → QR, phone number → send)
- [ ] `6.52` Quick Settings: toggle tiles, reorderable, add tiles (rotation lock, location, remote desktop)
- [ ] `6.53` GUI niri keybinding editor with conflict detection
- [ ] `6.54` On-screen keyboard (OSK) in session, toggle chip
- [ ] `6.55` Choose speaker/headphone audio port + per-app output
- [ ] `6.56` Shell event hooks running commands (startup, wallpaper change, lock, battery, Wi-Fi…) with environment variables
- [ ] `6.57` Configurable mouse/scroll/event actions for every module (left/right/middle click, scroll, on update)
- [ ] `6.58` Rename workspaces from the bar
- [ ] `6.59` Album art / image in notification content
- [ ] `6.60` App icon/text in workspace cells
- [ ] `6.61` Detailed sensors on the bar: fan RPM, voltage, motherboard/per-core temperature, sensor selection + pinning
- [ ] `6.62` Custom right-click menu per module (command list)
- [ ] `6.63` Keyboard layout per window / per physical keyboard
- [ ] `6.64` Suspend/resume processes (SIGSTOP/CONT), renice from the context menu
- [ ] `6.65` Snippets / text expansion (copied to clipboard)
- [ ] `6.66` Enable/disable and reorder search sources (providers); plugin-added providers
- [ ] `6.67` Pick the Nth action by keyboard on a popup
- [ ] `6.68` Printer management (CUPS): list, queue, cancel jobs, add printer, chip when printing
- [ ] `6.69` Lock screen: input field effects (color change on wrong/Caps/fail-timeout), enter/exit animations, dynamic labels
- [ ] `6.70` Per-day app usage time limits + blocking overlay
- [ ] `6.71` Browse online wallpaper sources (Wallhaven, Bing daily, Wikimedia…) + download
- [ ] `6.72` Wallpaper picker filtered by dominant color/resolution/favorites
- [ ] `6.73` New desktop widgets: label, button, sticker, quote, uptime, RSS, air quality (AQI), map
- [ ] `6.74` Pin folders/files + custom command shortcut buttons on the dashboard
- [ ] `6.75` Weather: multiple cities, weather alerts, UV, multi-day forecast
- [ ] `6.76` Global undo for deleting widgets/presets/clipboard/autostart/todo
- [ ] `6.77` Send files/text/links from the shell to the phone
- [ ] `6.78` Mount/unmount network & cloud drives (SMB/SFTP/WebDAV/rclone) in the system panel
- [ ] `6.79` Mono audio (downmix stereo → mono)
- [ ] `6.80` Dictionary / word definitions (`define`)
- [ ] `6.81` `/kill` by name or port + `/port`: who is listening on which port
- [ ] `6.82` Storage & cleanup: disk chart, large files, clean pacman/journal cache
- [ ] `6.83` Combined "About this machine" page + rename machine (hostname)
- [ ] `6.84` Custom commands at idle thresholds (on reach, on resume, before/after sleep)
- [ ] `6.85` UI density (compact/spacious)
- [ ] `6.86` Dock: popup folders, trash button, launcher button, overflow button
- [ ] `6.87` Custom module: refresh by signal, run condition, auto-restart, hide when empty
- [ ] `6.88` Options: item count limit, keep content when source app closes, confirm before deleting
- [ ] `6.89` Lock screen: blurred screenshot as background
- [ ] `6.90` Mirror phone notifications to the shell (device icon, group by device)
- [ ] `6.91` Versioned or command-driven automatic config backup/restore
- [ ] `6.92` Window count chip for a workspace
- [ ] `6.93` Always-visible sliders on the bar (volume, brightness, mic, keyboard backlight)
- [ ] `6.94` Alt-Tab in multiple styles (carousel, grid, compact), MRU, including minimized windows
- [ ] `6.95` Focused window control buttons on the bar (close / fullscreen / floating)
- [ ] `6.96` Levenshtein fuzzy matching for typos
- [ ] `6.97` Action buttons for clipboard images (open satty/gimp)
- [ ] `6.98` `journalctl` error log page filtered by level/service
- [ ] `6.99` Wallpaper change conditions/playlist (time, dawn, weather, battery, plugged display; ANY/ALL) + time-of-day wallpapers
- [ ] `6.100` Find phone / ping
- [ ] `6.101` Quick DNS switch (Cloudflare/Google/Quad9/custom)
- [ ] `6.102` Bluetooth: select A2DP codec (AAC/LDAC/aptX) + send files via OBEX
- [ ] `6.103` Browser bookmarks (Firefox/Chromium) in the launcher
- [ ] `6.104` SSH plugin (from `~/.ssh/config`/known_hosts), keys, run in terminal
- [ ] `6.105` File search with preview (image/text/PDF), drag-and-drop files to apps
- [ ] `6.106` Emacs-style editing keys in input fields (Ctrl+A/E/W/U/K)
- [ ] `6.107` Notifications on the lock screen (show/hide content, buttons on lock)
- [ ] `6.108` Firmware updates (fwupd)
- [ ] `6.109` Quick desktop shortcuts (app/URL/command tiles)
- [ ] `6.110` Tmux/zellij: list, attach, rename, delete sessions
- [ ] `6.111` Run arbitrary shell commands (`$ cmd`) / run in terminal, with history
- [ ] `6.112` Location service (GeoClue) with toggle + chip when apps use location; automatic timezone by location
- [ ] `6.113` Translate whole screen/region via OCR, overlay translation in place (+ dictionary lookup/Anki card after OCR)
- [ ] `6.114` In-game network metrics: ping Cloudflare/Google/router, jitter, packet loss
- [ ] `6.115` Floating toolbar while gaming (volume mixer, notes, clock, mute Discord)
- [ ] `6.116` Group notifications by topic, dismiss-group, scroll within group
- [ ] `6.117` Custom System Monitor widget: pick any sensor, display style (gauge/chart/table)
- [ ] `6.118` Multi-tab/multi-file notes, pop out into a floating window
- [ ] `6.119` Gamepad: button mapping, battery display
- [ ] `6.120` Toggle Orca (screen reader) + indicator
- [ ] `6.121` Chip counting failed systemd units (system + user)
- [ ] `6.122` Print the focused window's cwd (open terminal here)
- [ ] `6.123` Edit content + tag clipboard entries
- [ ] `6.124` Fast user switching + session runner
- [ ] `6.125` Scrolling line-by-line lyrics on the bar
- [ ] `6.126` Search fish/bash/zsh command history, Enter to copy
- [ ] `6.127` System region & formats (locale: date/number/currency)
- [ ] `6.128` Lock screen: grace period without password right after locking
- [ ] `6.129` Folder View / desktop icons (drag-and-drop files/apps/links)
- [ ] `6.130` Cheatsheet with user-added entries (custom sections/rows)
- [ ] `6.131` LAN file sharing (LocalSend compatible)
- [ ] `6.132` Notch / Dynamic Island bar style
- [ ] `6.133` Encrypt clipboard history on disk (Secret Service/gpg)
- [ ] `6.134` Built-in screenshot annotation/crop tool (arrows, boxes, text, blur)
- [ ] `6.135` Crosshair overlay (dot/cross, Valorant code input)
- [ ] `6.136` Window preview (thumbnail) on hover over dock/taskbar/switcher icons
