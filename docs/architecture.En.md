<div align="right">
  <a href="architecture.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="architecture.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="architecture.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# Architecture — Hoàng Đức Sell

A map for finding files: consult these diagrams first, open only the directory/file you need (do not scan the whole repo).
Parallel repo: `../hoangducdt-dot` (installer + dotfiles, installs this shell via module `20-sell.sh`).

## Diagram 1 — Structure & main modules

```mermaid
mindmap
  root((hoangducdt-sell))
    shell.qml
      ShellRoot loads every panel
      IPC qs ipc call
    modules/
      bar · dock · corners – bar has custom command modules · world clock
      dashboard · media · network
      launcher – quick AI translate · switcher · quickactions – timer + Pomodoro + source time, notes with checkboxes, QR code
      notifications · osd · tray · outside – click another monitor → close
      lock · session · polkit
      desktop · widgets · wallpaper · background
      settings/pages
      ai · syspanel · colorpick · cheatsheet
    services/
      Niri · Audio · Network · Media · PwLists – PipeWire lists copied by handler — 4.17
      Equalizer · Cava · Weather · SysInfo · Recorder – recording + continuous capture
      Battery · Brightness · KbdLight · PowerProfile · PowerTimer · Locks
      NiriCfg · AppCfg – shared CfgStore · AppWire · Fcitx · Notes
      ShellState · I18n · Sounds – 5 sound sets + a file per event · Paths · Privacy · Updates · GameMode · Welcome · NextSteps – what is left after install, Qt/Quickshell version mismatch · RecentFiles · Drives · Hotspot · Events – .ics · Usage
    components/
      Styled* · Chip · IconButton
      EdgePanel · Planet · WaveRing
      DottedRing · OrbitLinks
      Visualiser · VinylDisc · VSlider · SmoothWheel
      CfgStore – config write queue · RerunProcess
    theme/ + config/
      Theme.qml colours · sizes · radii · bar/dock edges per monitor
      Config.qml config.json
    lib/*.js
      pure logic · node tests
      orbit · bolt · battery · proc · locks
      screencfg per monitor: key = monitor identity – make model serial
      nmcli main network · ai MODES
      sounds · translate · custommods · worldclock · todos · pomodoro · kbdlight · notifs – quiet hours
      features – switch AI, dashboard, quick tools, keyboard shortcuts on/off as a whole
    scripts/
      niri-cfg-write · app-cfg-write
      ai-* · voice · sddm · plymouth
      packages/polkit root helper
      lint · smoke-headless · quickshell-next – weekly CI · gen-settings-index · link
      gen-sounds · gen-sddm-bg · gen-wallpaper · gen-fetch-logos – self-made sounds, login background, README wallpaper, animated fastfetch logos
      dev-nested · readme-shots – README screenshots · dev/vinput – virtual mouse + keys · dev/anim-measure · dev/frame-log – smoothness: Qt log, no screenshots
      git-guard + .githooks/ – commit author hook
    resources
      assets – sounds/<set>/ · logos · templates · sddm · niri/sell.kdl
      packages · tests · docs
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
    W1 --> OUT1["~/.config/niri"]
    W2 --> OUT2["~/.config other apps"]
    W1 & W2 --> BK["~/.local/state/hoangducdt/*-backups (flock, --expect md5)"]
    M -->|"pkexec helper"| ROOT["/usr/lib/hoangducdt/*: SDDM, Plymouth"]
    M -->|"About → Maintenance: kitty"| DOT["hoangducdt-dot install.sh --update / --restore (dot-dir)"]
    M --> OUT["Output: layer-shell on screen, sound, notifications, lock screen"]
```
