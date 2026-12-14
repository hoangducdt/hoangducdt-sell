<div align="right">
  <a href="DONE.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="DONE.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="DONE.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# PROJECT ROADMAP — Hoàng Đức Sell (hoangducdt-sell) — Done

> Work that is finished and tested, moved over from `ROADMAP.md` (same structure). No need to read it when starting new work;
> each item's log is in its `docs/X.Y-*.md` file. Unfinished work: `../ROADMAP.md`.

---

## 1. Core architecture & Installation (Shell / Installer)

- [x] `1.1` Shell skeleton, Theme, Config, I18n → `docs/1.1-core.md`
- [x] `1.2` Safe writing of user configuration → `docs/1.2-safe-writes.md`
- [x] `1.3` Install dependencies & link the shell → `docs/1.3-install-link.md`

## 2. Niri & Wayland Session

- [x] `2.1` Sync niri IPC (workspaces, windows, outputs) → `docs/2.1-niri-ipc.md`
- [x] `2.2` niri fragments & the niri Settings pages → `docs/2.2-niri-config.md`
- [x] `2.3` Lock screen, idle, session, polkit → `docs/2.3-lock-session.md`
- [x] `2.4` Apps launched from the shell get the login shell environment (dotnetup PATH, `DOTNET_ROOT`) (2026-12-08) → `docs/2.4-login-env.md`
- [x] `2.4.1` The dock launches through `Apps.exec` (2026-12-08) → `docs/2.4.1-dock-login-env.md`

## 3. Quickshell UI (Shell UI & Modules)

- [x] `3.1` Bar & modules → `docs/3.1-bar.md`
- [x] `3.2` Dock & pinned apps → `docs/3.2-dock.md`
- [x] `3.3` Dashboard: overview/weather, media + EQ, performance → `docs/3.3-dashboard.md`
- [x] `3.4` Orbit panels: Wi-Fi, Bluetooth, Audio → `docs/3.4-orbit-panels.md`
- [x] `3.5` Notifications & OSD → `docs/3.5-notifications-osd.md`
- [x] `3.6` Launcher, switcher, quick actions, AI → `docs/3.6-launcher-ai.md`
- [x] `3.7` Desktop widgets & wallpaper → `docs/3.7-desktop-wallpaper.md`
- [x] `3.8` Settings → `docs/3.8-settings.md`
- [x] `3.9` SDDM & Plymouth → `docs/3.9-login-boot.md`
- [x] `3.10` Clock at the weather centre in the widget clock style → `docs/3.10-weather-clock.md`
- [x] `3.11.1` Wi-Fi/Bluetooth with two rings like audio, dotted ring → `docs/3.11.1-orbit-rings.md`
- [x] `3.11.2` Network: the LAN is a satellite, the centre is the network carrying Internet → `docs/3.11.2-orbit-network.md`
- [x] `3.11.3` Wavy links with lightning flashes joining the centre to connected devices → `docs/3.11.3-orbit-links.md`
- [x] `3.11.4` Password entry: the centre zooms in → `docs/3.11.4-orbit-password.md`
- [x] `3.12` Audio: click the slider icon to mute/unmute, icon follows speaker/mic → `docs/3.12-audio-mute-icon.md`
- [x] `3.13` Music wave module: with no source it still looks as if stopped → `docs/3.13-visualiser-idle.md`
- [x] `3.14` Media: the default tab is Equalizer → `docs/3.14-media-default-eq.md`
- [x] `3.15` Battery option only shown on laptops → `docs/3.15-battery-laptop-only.md`
- [x] `3.16` AI tab chat box in the Claude Code (VS Code) style → `docs/3.16-ai-chat-input.md`
- [x] `3.17` Panel flashes its background right after opening → `docs/3.17-panel-flash.md`

## 4. Optimisation & Pre-release Verification

- [x] `4.1` Separating the core config from personal customisation → `docs/4.1-local-overrides.md`
- [x] `4.2` README: requirements, shortcuts, updating, uninstalling, troubleshooting → `docs/4.2-docs-onboarding.md`
- [x] `4.3` Pre-release Audit — 5 independent reviewers → `docs/4.3-pre-release-audit.md`
- [x] `4.4.1.1` Long-running processes die with the shell: helpers + lock screen → `docs/4.4.1.1-pdeathsig-lock.md`
- [x] `4.4.1.2` Long-running processes die with the shell: watchers → `docs/4.4.1.2-pdeathsig-watchers.md`
- [x] `4.4.1.3` Long-running processes die with the shell: the rest → `docs/4.4.1.3-pdeathsig-rest.md`
- [x] `4.4.2` Caps/Num Lock without forking → `docs/4.4.2-locks-poll.md`
- [x] `4.4.3` SysInfo on demand, AMD/Intel GPU, do not wake the dGPU → `docs/4.4.3-sysinfo-demand.md`
- [x] `4.4.4` Visualiser cost → `docs/4.4.4-visualiser-cost.md`
- [x] `4.4.5` Do not write config.json on every slider drag step → `docs/4.4.5-config-debounce.md`
- [x] `4.4.6` Startup does not rewrite unchanged config files → `docs/4.4.6-startup-writes.md`
- [x] `4.4.7` Clipboard: only work while open, clean the image cache → `docs/4.4.7-clipboard-cache.md`
- [x] `4.4.8` Less background polling: power, network → `docs/4.4.8-polling.md`
- [x] `4.4.9` Shared component to choose the screen for panels; fix the `screen` binding loop → `docs/4.4.9-focused-panel-window.md`
- [x] `4.4.10` Config writer: lock, a single queue, content through stdin → `docs/4.4.10-cfg-writer-lock.md`
- [x] `4.4.11` Notes: a single data source → `docs/4.4.11-notes-singleton.md`
- [x] `4.4.12` pkexec only runs root's helper; SDDM stage without symlinks → `docs/4.4.12-pkexec-helpers.md`
- [x] `4.4.13` Drop the /tmp fallback when XDG_RUNTIME_DIR is missing → `docs/4.4.13-runtime-dir.md`
- [x] `4.4.14` A syntax error in config.json must be reported → `docs/4.4.14-config-parse-error.md`
- [x] `4.4.15.1` install.sh: conflicting packages & missing session packages → `docs/4.4.15.1-install-packages.md`
- [x] `4.4.15.2` install.sh: no niri config yet, full removal, no duplicate runs → `docs/4.4.15.2-install-niri.md`
- [x] `4.4.15.3` install.sh: ask before enabling services, check versions → `docs/4.4.15.3-install-services.md`
- [x] `4.4.16.1` Laptop: battery module & low battery warning → `docs/4.4.16.1-battery.md`
- [x] `4.4.16.2` Laptop: the backlight is a real display → `docs/4.4.16.2-backlight.md`
- [x] `4.4.16.3` Automatic power saving on battery → `docs/4.4.16.3-battery-saver.md`
- [x] `4.4.17` Multi-monitor: fallback, stable names, widgets inside the screen → `docs/4.4.17-multi-monitor.md`
- [x] `4.4.18` Lower GPU/RAM cost of panels and background → `docs/4.4.18-render-cost.md`
- [x] `4.4.19` Remaining minor bugs (sell) → `docs/4.4.19-low-fixes.md`
- [x] `4.4.20` Plymouth/SDDM: rollback and precondition checks → `docs/4.4.20-boot-login-checks.md`
- [x] `4.5` Testing with a real mouse: Settings, 4.13, Lotus, Apply SDDM, voice (laptop: needs the user) → `docs/4.5-manual-checks.md`
- [x] `4.6` CONTRIBUTING / SECURITY / README in three languages → `docs/4.6-contributing-security.md`
- [x] `4.8` Commits authored by the user, also on cloud machines (git-guard) → `docs/4.8-git-guard.md`
- [x] `3.18.1` Per-screen bar settings: core + bar → `docs/3.18.1-screen-cfg-bar.md`
- [x] `3.18.2` Per-screen dock settings → `docs/3.18.2-screen-cfg-dock.md`
- [x] `3.18.3` Bar/Dock Settings page: choose Shared or each screen → `docs/3.18.3-screen-cfg-settings.md`
- [x] `4.10` Less idle background load: smooth GPU display, no process spawned every 2 s, dashboard orbit → `docs/4.10-idle-cost.md`
- [x] `4.11` Do not decode video nobody can see: hidden lock-screen preview, Qt player before probing mpvpaper → `docs/4.11-hidden-video.md`
- [x] `4.11` Wallpaper panel: Edit widgets button (commit 8ce3752)
- [x] `3.19` Resources widget: CPU temperature shows immediately → `docs/3.19-usage-cpu-temp.md`
- [x] `3.20` Audio satellite ring: do not draw an empty ring → `docs/3.20-empty-sound-ring.md`
- [x] `3.21` System tray: show the app's hover info (tooltip) above its menu, and alone when it has no menu → `docs/3.21-tray-tooltip.md`
- [x] `4.13` qs burns CPU on a static screen: basic render loop (13.65% → 0.55%) → `docs/4.13-static-screen-spin.md`
- [x] `4.9` niri switches show the real state (including the user's cfg), can be turned off (removes a line, with a prompt) → `docs/4.9-niri-flags-state.md`
- [x] `4.14` IPC `config set`: check the value before writing, say how to pass JSON as a single argument → `docs/4.14-ipc-config-args.md`
- [x] `4.12.1` Wallpaper video: 30 / 24 fps option (niri + mpvpaper ~23% → ~16.5% CPU) → `docs/4.12.1-video-fps.md`
- [x] `4.12.2` Wallpaper video pauses after N minutes without input (GPU P8, 23% → 0.5% CPU) → `docs/4.12.2-video-idle-pause.md`
- [x] `4.7.1` Video pauses when the screen dims/turns off; IdleWatch: idle.* takes effect (qs keeps the timeout from creation time) → `docs/4.7.1-idle-dim-video.md`
- [x] `4.7.2` niri-cfg-write.sh: lock before validate, --expect; NiriCfg retries on conflict → `docs/4.7.2-niri-cfg-write-lock.md`
- [x] `4.7.3` sddm-install: re-check on root's copy (TOCTOU) → `docs/4.7.3-sddm-toctou.md`
- [x] `4.7.4` AI: attaching a file/web uses one Process each time → `docs/4.7.4-ai-attach-race.md`
- [x] `4.7.5` Claude Code Auto-edit/Auto modes need a working directory → `docs/4.7.5-claude-workdir.md`
- [x] `4.7.6` nmcli: externally / modem / VPN → `docs/4.7.6-nmcli-devices.md`
- [x] `4.7.7` SysInfo AMD: dGPU + runtime_status → `docs/4.7.7-sysinfo-amd.md`
- [x] `4.7.9.1` bar.clock.dateStyle fallback `MEDIUM` → `docs/4.7.9.1-clock-datestyle.md`
- [x] `4.7.9.2` Merge general.terminal / launcher.terminal `MEDIUM` → `docs/4.7.9.2-terminal-key.md`
- [x] `4.7.9.3` appearance.export.*: off removes, on applies immediately `MEDIUM` → `docs/4.7.9.3-theme-export-toggle.md`
- [x] `4.7.9.4` Dock reserves space when bar.screens excludes a screen `MEDIUM` → `docs/4.7.9.4-dock-reserve.md`
- [x] `3.18.4.1` Core: bar position/thickness, per-screen dock position → `docs/3.18.4.1-geometry-core.md`
- [x] `3.18.4.2` Bar, reserved space, corner radius per screen → `docs/3.18.4.2-geometry-bar.md`
- [x] `3.18.4.3` Bar modules per screen (vertical/horizontal, icon size) → `docs/3.18.4.3-geometry-modules.md`
- [x] `3.18.4.4` Panels/popups aligned to the bar of the screen they open on → `docs/3.18.4.4-geometry-panels.md`
- [x] `3.18.4.5` Dock per screen + Settings allow editing each screen separately → `docs/3.18.4.5-geometry-dock-settings.md`
- [x] `4.7.8.1` Measure the RSS baseline + cost of each background-layer window `MEDIUM` → `docs/4.7.8.1-rss-baseline.md`
- [x] `4.7.8.2` Try merging desktop widgets into one window per screen `MEDIUM` → `docs/4.7.8.2-merge-widgets.md`
- [x] `3.19` Timer to shut down / reboot / lock / sleep → `docs/3.19-power-timer.md`
- [x] `4.12` Fewer idle wakeups: one df command, number of background-layer windows, CPU steps down after 14 minutes `LOW` → `docs/4.12-idle-wakeups.md`
- [x] `4.7.8.3` Long-term RSS leak tracking: no leak when idle, stepwise growth on events `MEDIUM` → `docs/4.7.8.3-rss-leak.md`
- [x] `4.7.10` Screen identity (make model serial; duplicates → port; read the old port key) `LOW` → `docs/4.7.10-screen-identity.md`
- [x] `4.7` Robustness, security & performance: the LOW part (R1–R5, watchers A/C) `LOW` → `docs/4.7-hardening.md`
- [x] `4.7.11` `/web`: only connect to a verified address (DNS rebinding) `LOW` → `docs/4.7.11-web-dns-rebinding.md`
- [x] `4.15` Settings → About: Maintenance + rounded-corner windows by default → `docs/4.15-about-maintenance.md`
- [x] `5.1` Shortcut cheat sheet as an overlay, with a search box (2026-12-03) → `docs/5.1-cheatsheet.md`
- [x] `5.2` Mic / camera / screen-sharing indicator (2026-12-03) → `docs/5.2-privacy-indicator.md`
- [x] `5.3` Count of packages waiting for updates (2026-12-03) → `docs/5.3-package-updates.md`
- [x] `5.4` VPN toggle (2026-12-03) → `docs/5.4-vpn-toggle.md`
- [x] `5.5` Peripheral device battery (2026-12-03; real devices not verified) → `docs/5.5-peripheral-battery.md`
- [x] `5.6` Swipe to dismiss popup notifications (2026-12-03) → `docs/5.6-swipe-notifications.md`
- [x] `5.7` Mouse wheel scrolling with inertia (2026-12-03) → `docs/5.7-smooth-wheel.md`
- [x] `5.8` Notification rules + automatic Do Not Disturb (2026-12-03) → `docs/5.8-notification-rules.md`
- [x] `5.9` Game mode switched on by hand (2026-12-03) → `docs/5.9-game-mode.md`
- [x] `5.10` Keep-screen-awake chip on the bar (2026-12-03) → `docs/5.10-caffeine-chip.md`
- [x] `5.11` First-run greeting + What's new after an update (2026-12-03) → `docs/5.11-welcome-whats-new.md`
- [x] `5.12` Pick the base colour among the wallpaper's prominent colours (2026-12-03) → `docs/5.12-wallpaper-source-colour.md`
- [x] `5.13` Unit conversion in the launcher + fix the decimal separator by locale (2026-12-03) → `docs/5.13-unit-conversion.md`
- [x] `5.14` Process list + stop with confirmation (2026-12-03) → `docs/5.14-process-list.md`
- [x] `5.8.1` Edit notification rules in Settings (2026-12-03) → `docs/5.8.1-notification-rules-ui.md`
- [x] `5.8.2` Mute an app for 1 hour right in the notification history (2026-12-03) → `docs/5.8.2-mute-app-from-history.md`
- [x] `5.15` WallColors remembers a request made while running (2026-12-03) → `docs/5.15-wallcolors-rerun.md`
- [x] `5.16` Airplane mode (2026-12-03) → `docs/5.16-airplane-mode.md`
- [x] `5.17` List of screen recordings (2026-12-03) → `docs/5.17-recordings-list.md`
- [x] `5.18` Scan QR / OCR a screen region (2026-12-03) → `docs/5.18-qr-ocr.md`
- [x] `5.19.1` Quick audio output switch + OSD naming the device (2026-12-03) → `docs/5.19.1-output-switch-osd.md`
- [x] `5.19.2` Choose the audio card profile (BT A2DP/HFP…) in the popup (2026-12-03) → `docs/5.19.2-card-profiles.md`
- [x] `5.20` Screen dims before auto-lock (2026-12-03) → `docs/5.20-dim-before-lock.md`
- [x] `5.21` Launcher: recent files (prefix `*`) (2026-12-03) → `docs/5.21-recent-files.md`
- [x] `5.23` Wi-Fi access point (hotspot) (2026-12-03) → `docs/5.23-hotspot.md`
- [x] `5.24.1` Read local `.ics` calendars (pure logic) (2026-12-03) → `docs/5.24.1-ics-parser.md`
- [x] `5.24.2` `.ics` calendar events on the month calendar (2026-12-03) → `docs/5.24.2-calendar-events.md`
- [x] `5.24.3` `.ics` calendar folder settings (2026-12-03) → `docs/5.24.3-calendar-settings.md`
- [x] `5.25` App usage time statistics (2026-12-03) → `docs/5.25-app-usage.md`
- [x] `5.26` Generate QR codes / barcodes (Quick tools) (2026-12-03) → `docs/5.26-qr-barcode.md`
- [x] `5.27` Settings: collapse / expand sidebar groups and in-page sections (2026-12-03) → `docs/5.27-settings-collapse.md`
- [x] `5.22.1` USB drives / memory cards in the System panel (2026-12-04) → `docs/5.22.1-removable-drives.md`
- [x] `5.22.2` Notification when a drive is plugged in (2026-12-04) → `docs/5.22.2-drive-notice.md`
- [x] `4.13.1` Basic render loop: the "half frame rate" came from the measurement method; the user confirmed no stutter (2026-12-04) → `docs/4.13.1-basic-loop-frame-drops.md`
- [x] `5.38` Calendar rolls over to the new day by itself + add an event when clicking a day (2026-12-04) → `docs/5.38-calendar-today.md`
- [x] `5.34` Clicking outside on another screen also closes Settings / panels (2026-12-04) → `docs/5.34-settings-click-outside.md`
- [x] `5.29` Audio panel display bug (2026-12-04) → `docs/5.29-audio-panel-layout.md`
- [x] `5.39` Visualiser does not drop to 0 when the playback source ends (2026-12-04) → `docs/5.39-eq-idle-zero.md`
- [x] `5.36` System panel joins the bottom edge when it touches the bottom (2026-12-04) → `docs/5.36-syspanel-bottom-edge.md`
- [x] `5.31.1` Fit the wallpaper to screens of a different aspect ratio (2026-12-04) → `docs/5.31.1-wallpaper-fit.md`
- [x] `5.31.2` Settings to choose how the wallpaper fits (2026-12-04) → `docs/5.31.2-wallpaper-fit-settings.md`
- [x] `5.33` Loading spinner when changing the wallpaper (2026-12-04) → `docs/5.33-wallpaper-loading.md`
- [x] `5.40` GPU always ≥ 30 %: wallpaper video defaults to 30 fps, visualiser capped at 30 draws/s (2026-12-04) → `docs/5.40-gpu-idle.md`
- [x] `5.28` Performance: choose sources, multi-source graph, clear process columns (2026-12-04) → `docs/5.28-perf-sources.md`
- [x] `5.30` Merge the power timers into the Timer tab + schedule at a specific time (2026-12-04) → `docs/5.30-timer-merge.md`
- [x] `5.32` Tooltips for icon buttons (2026-12-04) → `docs/5.32-tooltips.md`
- [x] `5.35` AI panel: load/unload Ollama models, drag and drop images/files (2026-12-04) → `docs/5.35-ai-models-drop.md`
- [x] `5.37` Light mode: WCAG AA contrast, opaque glass, desktop widgets (2026-12-04) → `docs/5.37-light-mode.md`
- [x] `4.16` Fixes from audit round 3 (shell) — HIGH, MEDIUM, LOW done 2026-12-05 (+ GTK crash when turning the screen off/on, idle CPU 3 % → 1 %) → `docs/4.16-audit3-fixes.md`, `docs/4.16.2-audit3-low.md`
- [x] `4.17` QML warnings at shell shutdown — 0 lines after 12 `qs kill` runs (2026-12-05) → `docs/4.17-teardown-warnings.md`
- [x] `5.0` New features + requests of 2026-12-04 (done 2026-12-05) → `docs/5.0-feature-ideas.md`
- [x] `5.41` Window open/close effect styles (rise from the bottom, fade, zoom, slide, bounce, curtain) via niri custom shaders (2026-12-05) → `docs/5.41-window-open-close-effects.md`
- [x] `4.18` Bugs after a clean install: a window opened from Settings sits under Settings (2026-12-05) → `docs/4.18-clean-install-fixes.md`
- [x] `4.19.1` Audit round 4 — shell MEDIUM (2026-12-05) → `docs/4.19.1-audit4-medium.md`
- [x] `4.19.2` Audit round 4 — shell LOW (2026-12-05; 3 items moved to `4.20`) → `docs/4.19.2-audit4-low.md`
- [x] `4.19` Fixes from audit round 4 — shell CRITICAL/HIGH + shared work (git-guard, identity) (2026-12-05; git history → `4.3.1`) → `docs/4.19-audit4-fixes.md`
- [x] `4.20` `LOW` Restructuring after audit 4: Process with a missing command still finishes, merge duplicates, Settings field for every readable key (2026-12-06) → `docs/4.20-audit4-refactors.md`
- [x] `4.21` `MEDIUM` Weekly CI running the shell against Quickshell master (headless cage) — first run on GitHub green (2026-12-06) → `docs/4.21-ci-quickshell-git.md`
- [x] `4.22` `HIGH` Fixes from the 2026-12-05 survey: web-read keeps the DNS rebinding block when a proxy is set, preset allow list, Node 22 test command, root helper copies regular files only (2026-12-06) → `docs/4.22-survey-fixes.md`
- [x] `5.42` Continuous recording (gpu-screen-recorder replay buffer) — code + tests, real run not verified (2026-12-06) → `docs/5.42-replay-buffer.md`
- [x] `5.43` Custom bar modules (icon + command output, not in presets) — code + tests, real run not verified (2026-12-06) → `docs/5.43-custom-bar-modules.md`
- [x] `5.44` Quick translate in the launcher via AI (`!`, no CLI agent, untrusted messages) — code + tests, real run not verified (2026-12-06) → `docs/5.44-quick-translate.md`
- [x] `5.45` Checkboxes in Notes + Pomodoro on the timer — code + tests, real run not verified (2026-12-06) → `docs/5.45-todos-pomodoro.md`
- [x] `5.46` Quiet hours: Do Not Disturb on a daily schedule, one timer to the next boundary — code + tests, real run not verified (2026-12-06) → `docs/5.46-quiet-hours.md`
- [x] `5.47` Laptop keyboard backlight: keys + OSD via brightnessctl — code + tests, real laptop not verified (2026-12-06) → `docs/5.47-kbd-backlight.md`
- [x] `5.48` Laptop battery charge limit via UPower EnableChargeThreshold (no root helper) — code + tests, real laptop not verified (2026-12-06) → `docs/5.48-charge-limit.md`
- [x] `5.49` World clock: bar clock tooltip, time zones queried from tzdata on hover — code + tests, real run not verified (2026-12-06) → `docs/5.49-world-clock.md`
- [x] `4.23` Rule to answer in the language of the message + three synchronised doc versions (`translations` test), both repos (2026-12-06) → `docs/4.23-three-languages.md`
- [x] `4.24` The shell warns by itself when Quickshell is not the 0.3 release (Settings → About + notification) (2026-12-06) → `docs/4.24-quickshell-version.md`
- [x] `4.25` `HIGH` Audit round 5 fixes — shell + shared work (root helper, displays, install from package, git-guard/email/PR) → `docs/4.25-audit5-fixes.md`
- [x] `4.25.1` `MEDIUM` Audit round 5 fixes — shell MEDIUM/LOW: git-guard `reference-transaction`, display profiles for twin monitors, README images without apps/measurements, 4.3 log split off (2026-12-07) → `docs/4.25.1-audit5-medium-low.md`
- [x] `4.30` `HIGH` Fixes for audit round 6 — shell + shared work (AI markdown filter, per-screen settings/wallpaper when a screen is unplugged, email in history) (2026-12-10: tests failing first; `dev/md-remote-check.sh`; real shell log 0 warnings) → `docs/4.30-audit6-fixes.md`
- [x] `4.26` `LOW` `qt.svg.draw` warning when opening the launcher: `IconImage` sized at creation, no more SVGs drawn at ≥4096 px (2026-12-07) → `docs/4.26-svg-buffer-warning.md`
- [x] `4.27` `LOW` `scripts/install.sh` (+ `link.sh`, `niri-include.sh`) messages in the interface language: `scripts/i18n.sh` + the `install-i18n.tsv` table, dot installer in English/Chinese → log in English/Chinese (2026-12-07) → `docs/4.27-install-sh-i18n.md`
- [x] `5.53` Switch whole large features on/off (AI, Dashboard, Quick tools, Keyboard shortcuts): off = not created — measurements wait for audit 5 (2026-12-06) → `docs/5.53-feature-toggles.md`
- [x] `5.54` Focus mode: Do not disturb + hidden bar/dock + Pomodoro, put back when off, hands over with game mode (2026-12-09, verified on the real machine 2026-12-09) → `docs/5.54-focus-mode.md`
- [x] `5.55` Auto game mode (fullscreen / app list), turns off only what it turned on, not again right after the user turned it off (2026-12-09, verified on the real machine 2026-12-09) → `docs/5.55-auto-game-mode.md`
- [x] `5.56` Command palette in the launcher `>`: 15 niri actions (fixed list, with their keys) + every Settings row (2026-12-09, verified on the real machine 2026-12-09) → `docs/5.56-command-palette.md`
- [x] `5.57` Clipboard: the watcher skips what a password manager marks (`CLIPBOARD_STATE=sensitive`) + pinned texts (`Ctrl+P`, 0600 file) (2026-12-09, verified on the real machine 2026-12-09) → `docs/5.57-clipboard-secrets-pin.md`
- [x] `5.58` Notifications: reply right on the popup (inline reply), the popup stays while typing (2026-12-09, verified on the real machine 2026-12-09) → `docs/5.58-notif-inline-reply.md`
- [x] `5.59` Accessibility: reduce motion (instant transitions, decorative movement + niri animations stopped) + high contrast (text 7:1, no glass) (2026-12-09, verified on the real machine 2026-12-09) → `docs/5.59-reduce-motion-contrast.md`
- [x] `5.60` Scrolling-workspace column map on the bar: **Columns** indicator face (real columns to scale, focused column lit, click/scroll to change column; data from the event stream, no polling) (2026-12-09, verified on the real machine 2026-12-09) → `docs/5.60-niri-column-map.md`
- [x] `5.59.1` Fixed animation durations → follow `Theme.animScale` / `Theme.calm`; test bans bare numbers and bare names (2026-12-09) → `docs/5.59.1-fixed-anim-durations.md`
- [x] `5.61` Default icon set Tela-circle-dark + Tela-circle-dracula (required package; applied once, never overrides an existing choice) (2026-12-09) → `docs/5.61-default-icons.md`
- [x] `5.62` Full emoji set: 3944 Unicode 17.0 emoji (flags, skin tones, keycaps, ZWJ) (2026-12-09) → `docs/5.62-full-emoji.md`
- [x] `5.63` AI tab stops flickering on long answers: blocks stay while text streams in (1656 → 29 blocks) (2026-12-09) → `docs/5.63-ai-stream-flicker.md`
- [x] `5.64` fastfetch logo: directory lock + per-PID temp file — two simultaneous runs used to break `magick` (2026-12-09) → `docs/5.64-orbit-logo-magick.md`
- [x] `5.65` One shared widget editor for the desktop and the lock screen (`EditSurface` + `lib/widgetedit.js`; the lock screen gets grid, snapping, Esc/Delete, add panel by group) (2026-12-09) → `docs/5.65-shared-widget-editor.md`
- [x] `5.66` Bugs found while auditing duplicated logic: `đ` in the theme search, drive monitoring no longer stops for good, per-PID temp files (usage, ics, autostart), clipboard restarts back off (2026-12-09) → `docs/5.66-dup-audit-bugs.md`
- [x] `5.67` Shared drawer / dialog windows (`DrawerWindow`), input boxes (`InputPill`), menu rows (`MenuRow`) — 12 windows, 3 inputs, 4 menus (2026-12-09) → `docs/5.67-shared-windows.md`
- [x] `5.68` Shared Settings controls (`CfgSwitch`/`CfgSlider`, `KindRow`, `OptionField`) and service process patterns (`Hold`, `restartPlan`, `RerunProcess`) — NightLight no longer off for good after 5 crashes (2026-12-09) → `docs/5.68-shared-settings-services.md`
- [x] `5.69` Shared helpers: one app name for every notification (`Proc.notifyArgv`), `scripts/lib.sh` (video frame with an ffmpeg fallback, 0644 writes), `Proc.haveArgv` (2026-12-09) → `docs/5.69-shared-helpers.md`
- [x] `5.70` Root helpers: the two `copy_as_caller` copies stay standalone, a test keeps them byte-identical — no extra root file (2026-12-09) → `docs/5.70-root-helper-lib.md`
- [x] `5.71` Jagged slanted edges on the wallpaper cards: `components/SkewClip.qml` (`CurveRenderer` + `fillItem`, no stencil clip), a test against `clip` + shear, `dev/aa-measure.sh` (6 % → 31–35 %) (2026-12-09) → `docs/5.71-skewed-card-aa.md`
- [x] `5.72` Game HUD replacing MangoHud: a Vulkan layer measuring FPS (`native/fps-layer`), sell's own panel on the Overlay layer, a Settings page; matches MangoHud (AVG / 1 % / 0.1 % low less than 1 FPS apart), works with Proton; the dot repo drops MangoHud + goverlay (2026-12-10) → `docs/5.72-game-hud.md`
- [x] `5.73` Game HUD — small points after the 5.72 final review: the layer's tables grow, lookups through the right instance, the HUD's quick beat read apart, one listener per socket, no warning on reload (2026-12-10) → `docs/5.73-game-hud-followups.md`
- [x] `5.74` AI: the Codex CLI works with Codex 0.177 — modes → sandbox, pictures via `--image`, models from Codex's cache, levels low…max, clear API errors; the dot repo adds a Codex module (AI group) (2026-12-12) → `docs/5.74-ai-codex.md`
- [x] `5.75` Screen recording: pause / resume (gpu-screen-recorder, SIGUSR2), discard; system panel, bar buttons, IPC, key `Mod+Ctrl+Shift+R` (2026-12-14, not verified on a real machine) → `docs/5.75-record-pause.md`
- [x] `5.76` Screen sharing: menu from the bar privacy chip switches niri's dynamic screencast target (focused window / other window / output / hide), stops PipeWire casts (2026-12-14, not verified on a real machine) → `docs/5.76-dynamic-cast.md`
- [x] `5.77` Notifications: "Copy code" button for 2FA / OTP codes (English / Vietnamese / Chinese), copied with a sensitive flag so clipboard history skips it; also in the notification history (2026-12-14, not verified on a real machine) → `docs/5.77-notif-otp-copy.md`
- [x] `5.78` Music: pick the player when several MPRIS players exist (previous / next, click "switch to …" on the card), pin a preferred player `media.pinnedPlayer`, IPC `media nextPlayer|prevPlayer|pinPlayer` (2026-12-14, not verified on a real machine) → `docs/5.78-media-player-pick.md`
- [x] `5.50` Display profiles keyed by the connected set, applied on plug/unplug (niri IPC, one screen always stays on) — real session OK, real dock not verified (2026-12-06) → `docs/5.50-display-profiles.md`
- [x] `5.51` Follow new Quickshell: the same code runs on 0.3.2 and `quickshell-git` (wrapped with `//@ if hasVersion`), CI green on both, real run on `master` (2026-12-06) → `docs/5.51-quickshell-compat.md`
- [x] `5.52` AUR package `hoangducdt-sell-git` (PKGBUILD generated from the package lists, namcap 0 errors, real run from `/usr/share`) + README "Install only the shell" (2026-12-06) → `docs/5.52-aur-package.md`
- [x] `4.30.1` Fixes for audit round 6 — shell MEDIUM/LOW (git-guard, KDL, nested niri, Game HUD, mpvpaper…) (2026-12-10) → `docs/4.30.1-audit6-medium-low.md`
- [x] `4.3` Pre-release audit (both repos, rules) — round 6 (2026-12-10) `NEEDS FIXES` → fixed in `4.30*`, dot `4.31*` (the R4 part too: 24 dot modules, real `--repair`) → `docs/4.3-pre-release-audit.md`
- [x] `4.3.1` Audit round 5 (after dot `4.15` + `4.21` + `4.20`; including the community batch: dot `4.18`–`4.21`, shell `4.24`) (history reset, `v1.0.0`, 2026-12-06) → `docs/4.3.1-audit5-and-history-reset.md`
