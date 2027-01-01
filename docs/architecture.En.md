<div align="right">
  <a href="architecture.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="architecture.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="architecture.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# Architecture — Hoàng Đức Sell

A map for finding files: consult these diagrams first, open only the directory/file you need (do not scan the whole repo).
Used by: the `hoangducdt-dot` installer (module `20-sell.sh`). This repo does not depend on it: development, tests and CI run on their own.

## Diagram 1 — Structure & main modules

```mermaid
mindmap
  root((hoangducdt-sell))
    shell.qml
      ShellRoot loads every panel
      IPC qs ipc call
    modules/
      bar · dock · corners – bar has a taskbar, module drawers, a notification bell, OneDrive and Google Drive tray icons, custom command modules, Columns workspace face – niri column map · edgehints: off-screen column arrows at screen edges · world clock · screen-share menu: switch niri dynamic cast target · dock: window previews on hover
      dashboard · media · network · bluetooth – pairing devices: PairDialog, PIN / confirm code for BtAgent · performance: PerfView, PerfSparkline, PerfCores, PerfHardware, PerfServices, PerfProcs
      breaks – full-screen break, app time limit
      launcher – quick AI translate, command palette: niri actions + Settings rows · switcher · quickactions – timer + Pomodoro + stopwatch + alarms + source time, notes with checkboxes, QR code
      notifications · undo – Undo bar · osd · dictation – the listening pill · osk – on-screen keyboard · tray · outside – click another monitor → close
      couch – couch mode: full-screen menu for the gamepad · gamehud – Game HUD: game stats panel on the Overlay layer, click-through · crosshair – crosshair overlay: 0;P;… codes
      apps/ – apps with their own window and process, rooted at app-name.qml: view – picture viewer · files – file manager: Windows 11 style tabs, talks to sell-files, archives ArchiveDialog + PackDialog · edit – text editor & diff: lib/textbuf.js, lib/editcmds.js, DiffTools.qml 2/3 panes + folders + Git, reads / writes through scripts/edit-io.sh · play – video and music player: Engine.qml on mpv + lib/playengine.js, conversion lib/playconvert.js, LAN LanLink.qml, MPRIS through sell-files mpris · pdf – PDF viewer: lib/pdf.js, scripts/pdf-worker.py in a sandbox · get – download manager: GetWindow, GetChoice, GetRow talking to sell-get · disks – drives: format, partitions, encryption, disk images
      lock – password + fingerprint · session · polkit
      desktop · widgets – EditSurface: one editor for the desktop + lock screen · wallpaper · background
      settings/pages – includes AudioPage: AudioMeterBar, AudioChannelsRow, recording, PipeWire device profiles
      ai · syspanel · colorpick · ocrtranslate · magnifier · cheatsheet · annotate – screenshot annotation
    services/
      Niri · Audio · Network · NetProfiles – IP, DNS, MTU per wired / in-use Wi-Fi profile, the card name via the lan-name helper · NetUsage – network data by day and month, monthly limit · CloudDrive – one of Sell's cloud drives: the sell-drive daemon over its socket, twice: OneDriveSell, GoogleDriveSell · OllamaLocal – the local Ollama: service, models – only when installed · Backup – the scheduled restic backup: schedule, run now, restore – only when installed · Firewall – the ufw firewall: on / off, ports through the firewall helper – only when installed · Account – the account: password, name, shell via passwd / chfn / chsh · Lid – closing a laptop lid via the lid helper, saved for the installer via dot-options · DataDrives – data drives mounted at start: /etc/fstab via the drives helper · SteamLibs – Steam game libraries: libraryfolders.vdf via app-cfg-write · SysCfg – system language, console keyboard, Secure Boot, system services · VpnExtra – one DNS for every connection via the nm-dns helper and systemd-resolved, saved for the installer via dot-options, proxy per VPN · Location – location switch · RemoteDesktop – wayvnc · AutoRotate – auto-rotation · NiriBinds – user binds per file · Osk – on-screen keyboard via wtype · Hooks – user commands on events · Media · PwLists – PipeWire lists copied by handler — 4.17
      Equalizer – EQ + mono audio · MicClean – microphone noise suppression: a virtual microphone from PipeWire's WebRTC module · Cava · Weather · AutoLocation – location from IP: weather, time zone · OcrTranslate – screen translation: OCR + AI, laid over the original · Magnifier – magnifier over a frozen picture of the screen · Feeds – RSS for widgets · AirQuality – air quality · MapTiles – cached OSM map tiles · SysInfo – machine figures + 1 hour of history · Gamepads – gamepads + battery, tester: Gaming page · MouseDpi – Razer mouse DPI level: OSD, tester · Rgb – RGB / ARGB lighting through OpenRGB · Wol – Wake-on-LAN: a system panel tile, packets sent through socat · Docker – the dashboard’s Docker tab: containers, CPU / RAM, live log, limits, images, volumes, networks · DockerStacks – compose stacks: run, update, edit the files through scripts/docker-stack.sh · DockerAuto – Docker automation: failure notices, restarts, new versions, backups through scripts/docker-auto.sh, run by the user’s systemd · DockerSetup – the Docker service and its data folder, through the docker-dir helper · RgbReact – lights following music / temperature / events, via scripts/rgb-direct.py · FailedUnits – failed systemd units · Crashes – tells when an app crashes: follows core dumps in the journal · WindowCwd – focused window folder · SysLocale – region & formats for every app: environment.d · LocalSend – LAN file sending · Island – bar island activity · ClipCrypt – clipboard history encrypted on disk · AiUsage – AI usage limits: Codex, Antigravity, Claude Code · Recorder – recording, pause, discard + continuous capture
      Battery · Brightness · KbdLight · DisplayProfiles · DisplayApply · DotOptions · ScreenMirror – mirror one screen onto another, wl-mirror · PowerProfile · PowerTimer · MediaPause – pauses media on lock / sleep · MediaTimer – media sleep timer with a fade-out · Locks
      NiriCfg · AppCfg – shared CfgStore · AppWire · Fcitx · Notes · EditLang – the text editor's languages: the built-in table + the user's own file · Undo – undo the latest deletion
      ShellState · I18n · EmacsKeys – Emacs keys in text fields · Sounds – 5 sound sets + a file per event · Paths · Privacy · MicLevel – signal level of the recording microphone · Updates · GameMode · Focus – focus: Do not disturb + hidden bar/dock + Pomodoro · Welcome · NextSteps – what is left after install, Qt/Quickshell version mismatch · RecentFiles · FileSearch – launcher @: plocate / fd · FilePreview – file preview in @ / *: image, PDF, text · Dict – launcher /define: Wiktionary · Bookmarks – launcher /bm: browser bookmarks · Ssh – launcher /ssh: hosts, keys · Mux – launcher /tmux: tmux, zellij sessions · ShellHistory – launcher /hist: fish, bash, zsh command history · RunHistory – launcher $: shell commands, history · ProcList – launcher /kill, /port: ps + ss · Places – folders, drives in the launcher · Drives · NetDrives – network / cloud drives: gio, rclone · Hotspot · Events – .ics, reminders + meeting link · Usage – app usage time, daily limits · LoginEnv – login shell environment for apps the shell launches – Apps.exec · OnlineWalls – wallpapers from the web: Bing, Wallhaven, Wikimedia
      GameHud – FPS from the Vulkan layer + hardware from SysInfo · GameProfiles – per-game profiles: HUD, crosshair, RGB, game mode · GameSessions – play session reports + history · Games – game library for the launcher's "/game": Steam, Heroic, Lutris · Couch – couch mode: a full-screen menu driven by the gamepad · GitHub – PR chip: checks + code scanning alerts through gh
      Ai · Voice – speech to text · Dictation – dictation into the focused window, through Voice + wtype · Lyrics · Calc · Dmenu – pick from a piped list · Emoji · Clipboard · Snippets – saved texts, launcher & · ScriptSearch – search providers added by scripts · Printers – CUPS printers, queue · FilePicker · Countdown · Stopwatch · Inhibitors – apps blocking sleep · Breaks – break reminders · Alarms – alarm clock · ScratchTerm – drop-down terminal · Trash – the trash · KdeConnect – phones · A11y – quick accessibility · WinSession – save/restore windows · Software – installed software, Install button for a missing package – InstallChip · PkgSearch – find & install packages, launcher + · DiskWarn – low disk space · DriveHealth – drive health: SMART through UDisks2 · Firmware – firmware updates via fwupd · Storage – dashboard Disks: big folders / files, cleanup · Journal – dashboard Journal: journalctl by level / service · MemPressure – memory pressure, PSI · Sticky – sticky windows across workspaces · Notifs
      Wallpaper – rules: time, sun, weather, battery, screens · WallColors – wallpaper colours, sizes · Thumbs · ScaledVideos · PreviewClips – video wallpaper · Widgets · Presets – export / import, asks before unfamiliar commands · ConfigBackup – versioned config.json backups · Fingerprint – enroll / delete fingerprints · ThemeExport · BrowserColors – colours for VS Code, Firefox/Zen · Templates – your colour templates · SysLook · Icons – app icons of the set in use · NightLight · AutoMode – auto light/dark by time / sun
      Idle · Session · Screenshot · Polkit · BtAgent · BtSend – send files over Bluetooth, OBEX · Airplane · SysTime · BootSplash · LoginTheme · LoginManager – install, enable and disable Sell's login manager · NiriConf – writes sell-*.kdl
    components/
      Styled* · Chip · IconButton · MenuRow · InputPill · SkewClip · Sparkline · KeyedListModel – preserves rows by key to prevent progress bar flicker
      DrawerWindow – drawer + dialog window frame
      EdgePanel · Planet · WaveRing
      DottedRing · OrbitLinks
      Visualiser · VinylDisc · VSlider · SmoothWheel
      CfgStore – config write queue · RerunProcess · SaveTimer – saves what is waiting when the page closes · RetryLater – tries a failed download again · Hold – hold a service while shown · ScaleRepaint – redraws a window after a scale change
    theme/ + config/
      Theme.qml colours · sizes · radii · bar/dock edges per monitor
      Config.qml config.json
    lib/*.js
      pure logic · node tests
      orbit · bolt · battery · proc · locks
      screencfg per monitor: key = monitor identity – make model serial
      dispprofiles display profiles by connected set – niri msg output
      nmcli main network · ai MODES
      sounds · translate · clipboard – skips passwords, pins · custommods · worldclock · todos · pomodoro · kbdlight · notifs – quiet hours · automode – sun times · caffeine – timed keep-awake, per app · lunar – lunar dates, week numbers, holidays
      loginenv – login shell environment: probe command, env -0 parsing, what to add
      features – switch AI, dashboard, quick tools, keyboard shortcuts on/off as a whole
      widgetedit – widget editor geometry: drag, resize, grid snapping, px ↔ ratio
      gamehud – FPS, AVG, 1 % / 0.1 % low as MangoHud, game chosen by the focused window
      audioports · audiometer · perfextra · editdiff · playengine · playconvert · playlan · downloads · filearchive – pure logic for audio, performance, diff, player, downloads, archives
    scripts/
      niri-cfg-write · app-cfg-write · template-write · fprint-delete-finger · lib.sh – shared helpers of user scripts
      app – opens one of Sell's apps · diff – opens 2/3-file or folder diff and acts as Git difftool / mergetool · browser-link – install / remove Native Messaging & browser extension package · audio-meter.py – live per-stream VU meter via parec · desktop-entries – the apps' application entries, icons and the Show in folder service, run through show-files
      fps-layer-build · fps-listen – Game HUD: build the layer, listen on the socket · pad-rumble – gamepad rumble test · pad-read – read the gamepad for the tester alone · mouse-dpi – reads a Razer mouse's DPI level
      onedrive-build – build sell-drive, install the Nautilus menu and two user services: OneDrive, Google Drive
      files-build – build sell-files · clip-build – build sell-clip · get-build – build sell-get · night-build – build sell-night · go-build: Go build with the user's go settings turned off, shared; takes a prebuilt binary in bin/ that matches the source · prebuild: prebuilds sell-files, sell-clip, sell-get, sell-night, sell-drive for the packages · login-setup, login-build, login-look, login-ctl – build the login manager, collect UI files and install the manager
      ai-* · voice · plymouth
      packages/polkit root helper
      lint · smoke-headless · smoke-tour – opens every part in a headless niri, CI · codeql – CodeQL as in CI, locally · quickshell-next – weekly CI · gen-settings-index · gen-emoji – emoji set · gen-material-icons – icon names for the picker · icon-index – finds icon files · link · install · i18n – vi/en/zh messages
      gen-sounds · gen-login-bg · gen-wallpaper · gen-fetch-logos – self-made sounds, login background, README wallpaper, animated fastfetch logos
      real-tour – opens every part in the real session through IPC + grim, changes no settings · real-admin-apply · real-admin-check – installs the root helpers + polkit, the user types the password, compares the installed copies with the repo · dev-nested · dev/headless – niri without a monitor for tests · dev/settings-cycle – warnings while going through Settings · readme-shots – README screenshots · dev/vinput – virtual mouse + keys · dev/upower-mock – fake UPower · dev/onedrive-fake – fake OneDrive / Google Drive daemon · dev/anim-measure · dev/frame-log – smoothness: Qt log, no screenshots · dev/icon-probe – icons that warn · dev/aa-measure – antialiasing on the real screen · dev/netdrive-sftp – real SFTP mount in a sandbox · dev/wol-capture – captures the Wake-on-LAN packet · dev/pipewire-private – a private PipeWire that sees no real cards · dev/mpris-fake – a fake MPRIS player · fake-udisks – a fake UDisks2 on a private bus for trying the disk app
      git-guard + .githooks/ – commit author hook · agent-room – discussion room for several agents
    site/
      public web site on GitHub Pages through pages.yml: content.js – words in 3 languages · drive, privacy – Sell Drive for the Google OAuth consent screen · style.css, app.js · built by scripts/gen-site, guide from the README, colours from lib/palette
    native/
      fps-layer – C Vulkan layer measuring FPS, draws nothing · built by scripts/fps-layer-build.sh
    files/
      sell-files – the file manager's Go helper, line-by-line JSON over stdin / stdout · listing: listing, natural name order · ops: copy, move, rename through a temporary file · watch: change watching · thumbs: freedesktop thumbnails inside bwrap · cloud: cloud drive state, keep / free up, links · portal: Sell's portal for every app: file chooser, screen sharing, screenshots, wallpaper, autostart, USB, appearance · show: Show in folder, D-Bus FileManager1 · archive: create, extract and manage archives, archive.Book through bsdtar / 7z inside bwrap · lan: DLNA / Chromecast discovery, SSDP, mDNS and local HTTP streaming · mpris: the player's MPRIS name · disks: drives through UDisks2
    get/
      sell-get – download manager: queue, several parts, checked resuming · fetch: one file · queue: the list, retries, limits · torrent: torrents and magnets through one libtorrent child process, session.py · edonkey: eD2k links through its own amuled · media: video / HLS / DASH downloads via yt-dlp · browser, pack: Native Messaging bridge and .crx / .xpi extension packer · tray: system tray icon over D-Bus
    browser/
      Manifest V3, the Firefox build packed as V2, browser extension for Edge, Brave, Firefox: background.js, button.js, rules.js, popup – hands off downloads with cookies/referer, detects HLS/DASH streams, floating media download button, context menus
    night/
      sell-night – night light over the wlr-gamma-control protocol · way: Wayland · colour: temperature to colour table · plan: the schedule
    clip/
      sell-clip – clipboard store: one file per entry, AES-256-GCM as it is written · vault: the store · keyring: the key in the keyring · the shell calls it through lib/clipstore.js when clipboard.sellStore is on, cliphist otherwise
    login/
      Sell's login manager, not installed on machines yet – pam: the root C process that asks PAM and opens sessions · cmd/sell-login: unprivileged Go service, D-Bus org.freedesktop.DisplayManager · internal: bus – custom D-Bus implementation, desk – state machine, people – users and sessions · greeter: script to start the greeter and its niri configuration · system: units, PAM files, polkit rules · rescue, kms, face: rescue screen drawn directly on the display · sessions: safe session · tried in a VM with dev/login-vm
    onedrive/
      OneDrive Go daemon – cmd/sell-drive · cmd/gdrive-probe: Google Drive sign-in trial, read-only · remote: the Drive interface every provider shares · graph: OneDrive – HTTP retries, 429, implements remote.Drive · gdrive: Google Drive – duplicate names, link pages, newer versions never overwritten · auth: device code, token 0600; Google through the browser, token in the keyring · quickxor · backup: move Desktop, Documents and Pictures into OneDrive · graphtest, gdrivetest: fake servers for tests
      store: SQLite source of truth, persistent inodes · delta: /delta sync preserves local changes
      place: contents on the disk picked, moved when it changes · content: block cache, Range downloads, hash verification · fusefs: FUSE via go-fuse, user.sell.* xattrs, mount command
      fusefs/write: apply changes locally first, then queue upload, mkdir, move, delete · names: names accepted by OneDrive
      queue: single-request uploads / sessions in multiples of 320 KiB, mkdir, move, delete, conflict copies, mass-delete protection
      integrations: Nautilus – Always keep on this device / Free up space / Share – view-only or editable links / View online / Version history menu items, status emblems
      pin / free up space via xattrs user.sell.pinned, state · LRU cache limited by cacheLimitGB
      daemon: run loop, status · ipc: newline-delimited JSON socket, progress events, ctl CLI
    resources
      assets – sounds/<set>/ · logos · templates · login · niri/sell.kdl
      packages · tests · docs · packaging/aur – the -git PKGBUILD generated by gen-aur; the -bin PKGBUILD generated by the release workflow for each release
```

## Diagram 2 — Main data flow

```mermaid
flowchart TD
    subgraph IN["Input"]
        U["Mouse / keys / IPC qs ipc call"]
        N["niri: workspace, window, output, screencast events"]
        SYS["System: PipeWire, NetworkManager, BlueZ, MPRIS, UPower, logind, fcitx5 D-Bus"]
        NET["Network: weather, lyrics, AI"]
        CFG["~/.config/hoangducdt/config.json"]
    end
    CFG --> C["config/Config.qml"]
    C --> T["theme/Theme.qml"]
    N -->|"niri msg outputs: port → monitor identity"| C
    C -->|"forScreen / screensOf / portOf: shared + per-monitor"| M
    N --> S
    SYS --> S
    NET --> S
    OD["onedrive/ sell-drive: Go daemon"] -->|"remote.Drive → graph: Retry-After, concurrency limit · auth: device code, refresh"| MS["Microsoft Graph + consumers sign-in"]
    OD -->|"token 0600 · onedrive.db: items, deltaLink, transfer queue"| ODS["~/.local/state/hoangducdt/onedrive/"]
    MS -->|"paginated /delta: me + shared folders"| OD
    MS -->|"/content Range: only the blocks needed for the read"| OD
    OD -->|"remote.Drive → gdrive, its own process --account gdrive · auth: browser, PKCE"| GG["Google Drive API"]
    OD -->|"FUSE: persistent inodes, xattr user.sell.state"| ODM["~/OneDrive, ~/GoogleDrive or the folder picked: file managers, applications"]
    OD -->|"sparse files stored in blocks"| ODC["~/.local/state/hoangducdt/onedrive/files/, or .OneDrive-data beside a folder on another disk"]
    ODM -->|"write locally first, then queue"| OD
    OD -->|"ipc: onedrive.sock, status + events"| S
    OD -->|"queue: PUT, upload sessions, PATCH, DELETE; check cTag before writing"| MS
    CFG2["~/.config/hoangducdt/onedrive.json: optional"] --> OD
    SVC["systemd user service: sell-onedrive.service, sell-gdrive.service (scripts/onedrive-build.sh)"] -->|"mount each drive's folder"| OD
    APPP["app-play.qml: Engine.qml (mpv), lib/play*.js"] -->|"line-by-line JSON: state out, commands back"| MPR["sell-files mpris: org.mpris.MediaPlayer2.hoangducdt_sell"]
    APPP -->|"line-by-line JSON: discover & cast DLNA / Chromecast"| LAN["sell-files lan: files/internal/lan"]
    APPD["app-disks.qml: disks/DisksWindow.qml, lib/disks.js"] -->|"line-by-line JSON: snapshot of all drives out, commands in"| DSK["sell-files disks: files/internal/disks"]
    DSK -->|"system D-Bus; refuses drives that run the system"| UDK["org.freedesktop.UDisks2"]
    MPR -->|"media card, media keys"| MEDIA["services/Media.qml, other apps"]
    APPD["app-pdf.qml: lib/pdf.js"] -->|"open, draw pages, text, find, copy; BMP images out to XDG_RUNTIME_DIR"| PDFW["scripts/pdf-open.sh → scripts/pdf-worker.py: poppler-glib inside bwrap: sees only that one file, no network"]
    PRN["services/Printers.qml: lib/printers.js"] -->|"finding: ippfind; own options: lpoptions"| CUPS["CUPS"]
    PRN -->|"add, rename, remove: pkexec"| PRNH["scripts/printers.sh → lpadmin"] --> CUPS
    NLS["services/NightLight.qml: lib/nightlight.js"] -->|"JSON lines: temperature, schedule"| NLP["sell-night"] -->|"wlr-gamma-control"| NIRIG["niri"]
    BEXT["browser/ extension (scripts/browser-link.sh)"] -->|"Native Messaging: sell-get browser"| GETD
    APPG["app-get.qml: lib/downloads.js"] -->|"JSON lines: sell-get talk → sell-get.sock"| GETD["sell-get serve: http(s) → .sellpart, media → yt-dlp, torrents and magnets → session.py (libtorrent), eD2k → amuled, ftp → curl, notify-send"]
    PERF["modules/dashboard/Perf*.qml: lib/processes.js, lib/gpuprocs.js, lib/perfextra.js"] -->|"only while the view is open: /proc, /sys, lsblk, busctl SMART, nvidia-smi, systemctl, top + ps"| PERFT["performance: CPU/RAM/disks/net/GPU/fans, app table, services"]
    AUD["AudioPage.qml: lib/audioports.js, lib/audiometer.js"] -->|"pactl, scripts/audio-meter.py (parec)"| SYS
    APPE["app-edit.qml: lib/textbuf.js, lib/editor.js, lib/edit*.js, DiffTools.qml"] -->|"open, save, stamp, hex, sums; keep, start; scripts/diff.sh for CLI / Git"| EIO["scripts/edit-io.sh"]
    APPF["app-files.qml: lib/filebrowser.js, lib/fileops.js, lib/fileshare.js, lib/filepick.js, lib/filearchive.js"] -->|"JSON lines: list, watch, copy, move, rename, mkdir, pack, extract, archive.Book; progress, name clash questions"| FM
    APPF -->|"view, restore, delete for good: lib/trash.js, components/TrashCan.qml; every drive"| TRASH
    APPF -->|"gio trash; undo: scripts/trash-restore.sh reads .trashinfo"| TRASH["freedesktop trash"]
    APPF -->|"Share (lib/fileshare.js): scripts/localsend.py, scripts/bt-sendfile.sh, xdg-email"| SHARE["Nearby devices, Bluetooth, email"]
    APPF -->|"eject from the sidebar: gio mount -e (USB), fusermount3 -u (sshfs, rclone), umount (fstab with user)"| DRV["USB and network drives"]
    XDP["xdg-desktop-portal (GTK, Qt, Electron, Flatpak apps)"] -->|"FileChooser over D-Bus: sell-files portal opens app-files.qml in chooser mode (SELL_PICK); on / off: scripts/file-portal.sh; on failure forwards to the gtk backend"| APPF
    XDP -->|"ScreenCast, Screenshot, Wallpaper, Usb: sell-files portal asks through app-share.qml (SELL_SHARE), lib/shareask.js"| APPSH["app-share.qml"]
    XDP -->|"RecordWindow / RecordMonitor: niri's org.gnome.Mutter.ScreenCast; the picture goes straight through PipeWire"| N
    FM["files/ sell-files: Go helper"] -->|"freedesktop thumbnails, makers run inside bwrap"| TH["~/.cache/thumbnails/"]
    FM -->|"per-item state: xattrs user.sell.state / pinned (only on FUSE); keep, free up; links over onedrive.sock / gdrive.sock"| ODM
    NAU["Nautilus: integrations/nautilus/sell_drive.py"] -->|"emblems: xattr user.sell.state; menu: socket (pin, share, web, versions)"| ODM
    GAME["Vulkan / Proton game + native/fps-layer"] -->|"frametimes over ~/.local/state/hoangducdt/fps.sock, scripts/fps-listen.py"| S
    GAMEX["OpenGL game (X11 window)"] -->|"the X server's Present events, sell-fps-x11, same fps.sock"| S
    GAMEW["OpenGL game (Wayland window)"] -->|"niri reports new pictures of the focused window, sell-fps-wayland, same fps.sock"| S
    CPUW["packages/cpu-power: systemd service, not root"] -->|"whole watts every second over /run/hoangducdt-cpu-power.sock, services/CpuPower"| S
    U --> ST["services/ShellState: which panel is open, which tab"]
    S["services/*.qml singletons"] --> L["lib/*.js: pure logic, tested"]
    L --> S
    S --> M["modules/*: bar, dock, dashboard, network, settings…"]
    ST --> M
    T --> M
    M --> CMP["components/*: shared UI blocks"]
    M -->|"Config.set"| C
    C -->|"write"| CFG
    M -->|"change niri config"| W1["scripts/niri-cfg-write.sh: back up, niri validate, write"]
    M -->|"kitty, fish, starship, Claude"| W2["scripts/app-cfg-write.sh: back up then write"]
    M -->|"input method"| W3["scripts/fcitx-set.py: D-Bus SetConfig"]
    S -->|"Templates: colour template"| W4["scripts/template-write.sh: only inside $HOME, back up foreign files, flock"]
    W1 --> OUT1["~/.config/niri"]
    W2 --> OUT2["~/.config other apps"]
    W4 --> OUT2
    W1 & W2 & W4 --> BK["~/.local/state/hoangducdt/*-backups (flock, --expect md5)"]
    M -->|"pkexec helper"| ROOT["/usr/lib/hoangducdt/*: login-ctl, Plymouth"]
    M -->|"About → Maintenance: kitty"| DOT["hoangducdt-dot install.sh --update / --restore (dot-dir)"]
    M --> OUT["Output: layer-shell on screen, sound, notifications, lock screen"]
```
