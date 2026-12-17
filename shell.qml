//@ pragma UseQApplication
//@ pragma Env QS_NO_RELOAD_POPUP=1
//@ pragma Env QSG_RENDER_LOOP=basic
// (niri answers a still surface's frame callback about once a second: with Qt's 100 ms timeout every
// window went unexposed and redrew each second — audit 4 R5#P1, tests/gpuidle.test.js)
//@ pragma Env QT_WAYLAND_FRAME_CALLBACK_TIMEOUT=5000
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.services
import "modules/ai"
import "modules/background"
import "modules/bar"
import "modules/undo"
import "modules/lock"
import "modules/dashboard"
import "modules/desktop"
import "modules/dock"
import "modules/widgets"
import "modules/colorpick"
import "modules/ocrtranslate"
import "modules/annotate"
import "modules/osk"
import "modules/notifications"
import "modules/outside"
import "modules/launcher"
import "modules/network"
import "modules/osd"
import "modules/gamehud"
import "modules/couch"
import "modules/polkit"
import "modules/bluetooth"
import "modules/breaks"
import "modules/cheatsheet"
import "modules/tray"
import "modules/corners"
import "modules/edgehints"
import "modules/switcher"
import "modules/quickactions"
import "modules/session"
import "modules/settings"
import "modules/syspanel"
import "modules/wallpaper"
import "lib/styles.js" as Styles
import "lib/ipcset.js" as IpcSet
import "lib/defaults.js" as Defaults
import "lib/crosshair.js" as CH
import "lib/features.js" as Features
import "lib/custommods.js" as CM

ShellRoot {
    Component.onCompleted: {
        ThemeExport.init();
        Clipboard.refresh();
        // Instantiate background services.
        void [Idle.active, NightLight.enabled, Polkit.active, Brightness.available, BtAgent.active, Equalizer.enabled, NiriConf.dir, Recorder.available, Updates.enabled, Battery.present, GameMode.active, Focus.active, Welcome.ready, NextSteps.steps, Usage.enabled, Drives.listed, DisplayProfiles.key, SysLook.wantDefaultIcons, Events.remindMinutes, AutoMode.planned, Alarms.anyOn, Breaks.on, Trash.autoDays, WinSession.autoRestore, Notes.loaded, DiskWarn.on, Sticky.on, MemPressure.on, VpnExtra.loaded, AutoRotate.available, Hooks.ready, Undo.ready, ConfigBackup.ready, AutoLocation.on, LocalSend.receiveOn, Rgb.enabled, GameProfiles.key];
    }

    Background {}
    WidgetHost {}
    WidgetEditor {}
    ColorPickOverlay {}
    LazyLoader { active: OcrTranslate.image !== ""; OcrTranslateOverlay {} }   // 6.113.2
    LazyLoader { active: Screenshot.annotateFile !== ""; Annotate {} }   // 6.134
    Bar {}
    Dock {}
    Toasts {}
    UndoBar {}    // 6.76
    Osd {}
    LazyLoader { active: Osk.open; OskPanel {} }   // 6.54: on-screen keyboard (created while shown)
    HudWindow {}
    LazyLoader { active: GameHud.deskOpen; GameDesk {} }   // 6.115
    LazyLoader { active: Couch.open; CouchMode {} }   // 6.151: couch mode
    LazyLoader { active: (GameProfiles.crosshair?.enabled ?? Config.get("crosshair.enabled", false)) === true; Crosshair {} }   // 6.135 (6.147: or the open game's profile)
    LazyLoader { active: Notes.popped; NotesWindow {} }   // 6.118.2
    WallpaperPicker {}
    Launcher {}
    // big optional parts (lib/features.js): created only while turned on (Settings → Chung → Tính năng)
    LazyLoader { active: Features.on(Config.get("features", {}), "dashboard"); Dashboard {} }
    TrayDrawer {}
    BarInfoDrawer {}   // 6.155.2
    Corners {}
    EdgeHints {}
    Switcher { id: switcher }
    DockMenu {}
    DockPopup {}
    LazyLoader { active: Config.get("dock.windowPreviews", true) === true; DockWindows {} }   // 6.136.1
    LazyLoader { active: Config.get("bar.taskbar.previews", true) === true; BarWindows {} }   // 6.136.2
    CastMenu {}
    WsRename {}   // 6.58
    WinMenu {}
    BarMenu {}    // 6.62
    DesktopMenu {}
    LazyLoader { active: Features.on(Config.get("features", {}), "quickactions"); QuickActions {} }
    LazyLoader { active: Features.on(Config.get("features", {}), "ai"); AiPanel {} }
    SystemPanel {}
    NetworkPopup {}
    SessionMenu {}
    LazyLoader { active: Features.on(Config.get("features", {}), "cheatsheet"); Cheatsheet {} }
    PolkitDialog {}
    PairDialog {}
    BreakOverlay {}
    LimitOverlay {}
    SettingsWindow {}
    OutsideClick {}
    Lock { id: lockScreen }

    // 6.76: undo the newest deletion (widget, preset, clipboard entry, autostart line, to-do)
    // 6.77: text, a link or a file path to the first phone online (KDE Connect); "" = sent
    IpcHandler {
        target: "phone"
        function send(payload: string): string { return KdeConnect.send("", payload) || "ok"; }
        function sendClipboard(): void { KdeConnect.sendClipboard(""); }
        // 6.100: find my phone — ring / ping a phone by id, "" = the first online
        function ring(id: string): string { return KdeConnect.find(id, "ring") || "ok"; }
        function ping(id: string): string { return KdeConnect.find(id, "ping") || "ok"; }
    }
    // 6.87.1: run a custom bar module again now — by id (custom-1), "all", or the signal number set on
    // it (what `pkill -RTMIN+N` does elsewhere); returns how many modules that is
    IpcHandler {
        target: "custom"
        function refresh(id: string): string {
            ShellState.customRefresh(id, 0);
            return String(CM.normalize(Config.get("customModules", [])).filter(m => CM.matches(m, id, 0)).length);
        }
        function refreshSignal(n: int): string {
            ShellState.customRefresh("", n);
            return String(CM.normalize(Config.get("customModules", [])).filter(m => CM.matches(m, "", n)).length);
        }
    }
    // 6.131.1: a file to a LocalSend device by address (port 53317, https); "" = started
    IpcHandler {
        target: "localsend"
        function send(ip: string, path: string): string { return LocalSend.send({ ip, alias: ip, port: 53317, protocol: "https" }, [path]) || "ok"; }
        function sendHttp(ip: string, path: string): string { return LocalSend.send({ ip, alias: ip, port: 53317, protocol: "http" }, [path]) || "ok"; }
    }
    IpcHandler {
        target: "undo"
        function apply(): string { return Undo.undo() ? "ok" : "nothing"; }
    }
    IpcHandler {
        target: "audio"
        function up(): void { Audio.up(); }
        function down(): void { Audio.down(); }
        function mute(): void { Audio.toggleMute(); }
        function micMute(): void { Audio.toggleMicMute(); }
        function nextOutput(): void { Audio.cycleOutput(1); }
        function prevOutput(): void { Audio.cycleOutput(-1); }
        function set(percent: int): void { Audio.setVolume(percent / 100); }
    }

    // 6.122: the focused window's working directory; a terminal there (Mod+Alt+Return)
    IpcHandler {
        target: "window"
        function cwd(): string { const d = WindowCwd.dir || WindowCwd.home; WindowCwd.refresh(); return d; }
        function terminal(): void { WindowCwd.terminal(); }
    }

    // 6.120: the Orca screen reader on / off (Mod+Alt+S in niri/sell.kdl)
    IpcHandler {
        target: "a11y"
        function orca(): void { A11y.toggleOrca(); }
    }

    // 6.118.2: the notes window (again while open: focus it)
    IpcHandler {
        target: "notes"
        function popout(): void { Notes.popout(); }
    }

    // 6.139: AI usage limits as the chips show them
    IpcHandler {
        target: "aiusage"
        function state(): string { return AiUsage.state(); }
        function refresh(): void { AiUsage.acquire(); AiUsage.refresh(); AiUsage.release(); }
    }
    // 6.135: the crosshair overlay — on / off, a "0;P;…" code (a broken code is refused)
    IpcHandler {
        target: "crosshair"
        function toggle(): void { Config.set("crosshair.enabled", Config.get("crosshair.enabled", false) !== true); }
        function on(): void { Config.set("crosshair.enabled", true); }
        function off(): void { Config.set("crosshair.enabled", false); }
        function code(c: string): string {
            if (!CH.parse(c)) return "bad code";
            Config.set("crosshair.code", c.trim());
            return "ok";
        }
    }
    IpcHandler {
        target: "couch"   // 6.151: couch mode (services/Couch.qml)
        function toggle(): void { Couch.toggle(); }
        function nav(step: string): void { if (["up", "down", "left", "right", "select", "back", "close"].indexOf(step) >= 0) Couch.nav(step); }   // (as the pad would: checks, other devices)
        function state(): string { return JSON.stringify({ open: Couch.open, index: Couch.index, armed: Couch.armed, count: Couch.count, gameFocused: Couch.gameFocused }); }
    }
    IpcHandler {
        target: "gamehud"
        function toggle(): void { GameHud.toggle(); }
        function on(): void { GameHud.on(); }
        function off(): void { GameHud.off(); }
        function reset(): void { GameHud.reset(); }
        function desk(): void { GameHud.deskOpen = !GameHud.deskOpen; }   // 6.115: the game desk
        // what the HUD would show, as JSON (checks; docs/5.72-game-hud.md)
        // (stat from the frames also while the HUD is hidden: measuring what the HUD itself costs)
        function info(): string { const st = GameHud.measure(); return JSON.stringify({ visible: GameHud.visible, layer: GameHud.layerState, source: GameHud.source, stat: st ? Object.assign({}, st, { ft: st.ft.length }) : null, hw: GameHud.hw }); }
    }

    IpcHandler {
        target: "media"
        function playPause(): void { Media.playPause(); }
        function next(): void { Media.next(); }
        function prev(): void { Media.prev(); }
        // several players (5.78): switch which one the controls drive, pin it
        function nextPlayer(): void { Media.cyclePlayer(1); }
        function prevPlayer(): void { Media.cyclePlayer(-1); }
        function pinPlayer(): void { Media.togglePin(); }
    }

    IpcHandler {
        target: "wallpaper"
        function set(path: string): void { Wallpaper.trySet(path); }
        function next(): void { Wallpaper.next(); }
        function current(): string { return Wallpaper.current; }
        // video playback resolution, same path as the picker's chips: screens "DP-1,DP-3" or "" (all); value JSON (null/"auto"/720/…/"source")
        function resolution(screens: string, value: string): void { ScaledVideos.setChoice(screens ? screens.split(",") : [], JSON.parse(value)); }
        // debug: per screen the file, what mpvpaper plays, whether it runs, whether the still frame covers it
        function status(): string { return JSON.stringify({ playback: Wallpaper.playback, scaled: { choice: ScaledVideos.choice, working: ScaledVideos.working, queue: ScaledVideos.queue.length, failed: Object.keys(ScaledVideos.done).filter(k => ScaledVideos.done[k] === false) } }); }
        function toggle(): void { ShellState.toggle("wallpaper", ""); }
        // 6.71: wallpapers on the web — onlineLoad bing|wallhaven|wikimedia "<query>", onlineMore, onlineList (JSON),
        // onlineGet <index> (download; apply "1": make it the wallpaper)
        function onlineLoad(source: string, query: string): void { OnlineWalls.load(source, query); }
        function onlineMore(): void { OnlineWalls.more(); }
        function onlineList(): string { return JSON.stringify({ source: OnlineWalls.source, busy: OnlineWalls.busy, error: OnlineWalls.error, next: OnlineWalls.next, dir: OnlineWalls.dir, states: OnlineWalls.states, items: OnlineWalls.items }); }
        function onlineGet(index: int, apply: string): void { const it = OnlineWalls.items[index]; if (it) OnlineWalls.download(it, apply === "1"); }
    }

    IpcHandler {
        target: "launcher"
        function toggle(): void { ShellState.openPanel === "launcher" ? ShellState.close() : ShellState.openLauncher(""); }
        function open(prefix: string): void { ShellState.openLauncher(prefix); }
        // 6.12 dmenu mode: scripts/dmenu.sh calls this (folder: its list + FIFO)
        function dmenu(folder: string, prompt: string): void { Dmenu.start(folder, prompt); }
    }

    // 6.38: sticky windows (services/Sticky.qml) — bind a niri key to `qs ipc call sticky toggle`
    IpcHandler {
        target: "sticky"
        function toggle(): void { Sticky.toggleFocused(); }
        // the sticky windows now, as JSON [{ id, app_id, title }]
        function list(): string { return JSON.stringify((Niri.windows ?? []).filter(w => Sticky.has(w)).map(w => ({ id: w.id, app_id: w.app_id, title: w.title }))); }
    }

    // 6.21.1: the full-screen break now (to try it), or ended
    IpcHandler {
        target: "breaks"
        function now(): void { Breaks.start(["eyes"]); }
        function skip(): void { Breaks.finish(); }
    }

    // 6.65: snippets — copy one by key (for a niri key: spawn "qs" "-c" "hoangducdt" "ipc" "call" "snippets" "copy" "addr")
    IpcHandler {
        target: "snippets"
        function copy(key: string): bool { return Snippets.copyKey(key); }
        function toggle(): void { ShellState.openPanel === "launcher" ? ShellState.close() : ShellState.openLauncher("&"); }
    }
    IpcHandler {
        target: "clipboard"
        function toggle(): void { ShellState.openPanel === "launcher" ? ShellState.close() : ShellState.openLauncher(";"); }
        // 6.4 private mode
        function pause(): void { Clipboard.setPaused(true); }
        function resume(): void { Clipboard.setPaused(false); }
        function togglePause(): void { Clipboard.setPaused(!Clipboard.paused); }
    }

    // 6.50: XF86TouchpadToggle → touchpad off / on (sell-input.kdl, niri reloads it; the OSD shows it)
    IpcHandler {
        target: "osk"
        function toggle(): void { Osk.toggle(); }
    }
    IpcHandler {
        target: "touchpad"
        function toggle(): void { NiriConf.set("input.touchpad.off", (NiriConf.inputCfg?.touchpad?.off ?? false) !== true); }
    }
    IpcHandler {
        target: "brightness"
        // Applies to every external monitor (DDC/CI).
        // The focused screen (a laptop panel's backlight or a DDC monitor); every screen when the
        // focused one can't be set; brightnessctl as the last resort when nothing was found.
        function up(): void { Brightness.stepKey(Brightness.prefs.step); }
        function down(): void { Brightness.stepKey(-Brightness.prefs.step); }
        function set(percent: int): void { Brightness.setAll(percent); }
    }

    IpcHandler {
        target: "screenshot"
        function region(): void { Screenshot.region(); }
        function screen(): void { Screenshot.screen(); }
        function window(): void { Screenshot.window(); }
        function color(): void { Screenshot.pickColor(); }
        function qr(): void { Screenshot.scan("qr"); }
        function ocr(): void { Screenshot.scan("ocr"); }
        function translate(): void { OcrTranslate.start(); }   // 6.113: translate the text on the screen
        function annotate(path: string): void { Screenshot.annotate(path); }   // 6.134: a picture in the annotation window
        function edit(): void { Screenshot.editLatest(); }   // 6.134.2: the newest screenshot in the editor picked in Settings (screenshot.editor)
    }

    IpcHandler {
        target: "winsession"
        function save(): void { WinSession.save(); }
        function restore(): void { WinSession.restore(); }
    }
    IpcHandler {
        target: "scratchterm"
        function toggle(): void { ScratchTerm.toggle(); }
    }
    IpcHandler {
        target: "session"
        function toggle(): void { ShellState.toggle("session", ""); }
        // 6.124.1: lock, then the display manager's greeter (read now if the power menu never opened)
        function switchUser(): string { return Session.switchUser(); }
    }

    IpcHandler {
        target: "powertimer"
        // set <poweroff|reboot|lock|suspend> <minutes> · pause · resume · cancel · status · open (the Quick tools tab)
        function set(action: string, minutes: string): string { return PowerTimer.set(action, parseFloat(minutes)) ? "ok" : "bad action or minutes (1…1440)"; }
        function cancel(): void { PowerTimer.cancel(); }
        function pause(): void { PowerTimer.pause(); }
        function resume(): void { PowerTimer.resume(); }
        // Quick tools open on the power timer tab
        function open(): void { ShellState.quickPower = true; if (ShellState.openPanel !== "quickactions") ShellState.toggle("quickactions", ""); }
        function status(): string { return JSON.stringify({ plan: PowerTimer.plan, remaining: PowerTimer.remaining }); }
    }

    IpcHandler {
        target: "bootsplash"
        // video boot splash: build frames (no root); installing needs the Settings button (polkit)
        function build(): void { BootSplash.build(); }
        function status(): string { return JSON.stringify({ current: BootSplash.current, themes: BootSplash.themes.map(t => t.name + ":" + t.frames.length), busy: BootSplash.busy, built: BootSplash.builtFrames.length, mb: BootSplash.builtMB, message: BootSplash.message }); }
    }

    IpcHandler {
        target: "login"
        // SDDM login theme: preview (greeter --test-mode) and status; installing needs the Settings button (polkit)
        function preview(): void { LoginTheme.preview(); }
        function status(): string { return JSON.stringify({ current: LoginTheme.current, installed: LoginTheme.installed, ours: LoginTheme.ours, vkb: LoginTheme.vkbAvailable, busy: LoginTheme.busy, message: LoginTheme.message }); }
    }

    IpcHandler {
        target: "nightlight"
        function toggle(): void { NightLight.toggle(); }
    }

    IpcHandler {
        target: "focus"
        function toggle(): void { Focus.toggle(); }
        function status(): string { return JSON.stringify({ active: Focus.active, state: Focus.state }); }
    }

    IpcHandler {
        target: "gamemode"
        function toggle(): void { GameMode.toggle(); }
        function status(): string { return JSON.stringify({ active: GameMode.active, state: GameMode.state }); }
    }

    IpcHandler {
        target: "idle"
        function toggleCaffeine(): void { Idle.setCaffeine(!Idle.caffeine, 0); }
        // 6.2: keep the screen on for N minutes (0 = until turned off)
        function caffeineFor(minutes: string): string { const m = parseInt(minutes); if (!(m >= 0)) return "bad minutes"; Idle.setCaffeine(true, m); return "ok"; }
    }

    IpcHandler {
        target: "notifs"
        function toggleDnd(): void { Notifs.toggleDnd(); }
        // 6.7: DND for N minutes, or "morning"
        function dndFor(choice: string): string { if (choice === "morning") { Notifs.setDndFor("morning"); return "ok"; } const m = parseInt(choice); if (!(m > 0)) return "bad: minutes or morning"; Notifs.setDndFor(m); return "ok"; }
        function clear(): void { Notifs.clear(); }
        // the newest popup from the keyboard (5.82): its default action, close it, copy its one-time code
        function activateLatest(): void { Notifs.activateLatest(); }
        function dismissLatest(): void { Notifs.dismissLatest(); }
        // 6.67: its Nth action button (1-based, the number shown on the popup's buttons)
        function action(n: string): string { return Notifs.actionLatest(n) ? "ok" : "none"; }
        function copyCode(): void { Notifs.copyLatestCode(); }
    }

    IpcHandler {
        target: "lock"
        function lock(): void { ShellState.lock(); }
        // the lock screen in a normal window, without locking (Esc closes)
        function preview(): void { lockScreen.togglePreview(); }   // (ignored while locked)
        function edit(): void { lockScreen.editLayout(); }          // the preview with the widget editor
    }

    IpcHandler {
        target: "widgets"
        function edit(): void {
            const out = Niri.workspaces.find(w => w.is_focused)?.output ?? (Quickshell.screens[0]?.name ?? "");
            Widgets.editing ? Widgets.stopEdit() : Widgets.startEdit(out);
        }
        // select the first widget of a type (while editing): "clock", "visualiser", …
        function select(type: string): string {
            const w = Widgets.list.find(x => x.type === type);
            if (!w) return "none";
            Widgets.selected = w.id;
            return w.id;
        }
    }

    IpcHandler {
        target: "switcher"
        function next(): void { switcher.step(1); }
        function prev(): void { switcher.step(-1); }
    }

    // keyboard backlight (5.47): the backlight keys in niri/sell.kdl
    IpcHandler {
        target: "kbdlight"
        function up(): void { KbdLight.press(1); }
        function down(): void { KbdLight.press(-1); }
    }

    IpcHandler {
        target: "record"
        function toggle(): void { Recorder.toggle("screen"); }
        function region(): void { Recorder.toggle("region"); }
        function stop(): void { Recorder.stop(); }
        function pause(): void { Recorder.setPaused(true); }      // 5.75 (gsr only): pause / resume / either
        function resume(): void { Recorder.setPaused(false); }
        function togglePause(): void { Recorder.togglePause(); }
        function status(): string { return JSON.stringify({ recording: Recorder.recording, paused: Recorder.paused, replaying: Recorder.replaying }); }
        function discard(): void { Recorder.discard(); }          // stop, the file removed
        function saveReplay(): void { Recorder.saveReplay(); }   // replay buffer (5.42): the last N seconds → file
    }

    IpcHandler {
        target: "eq"
        function toggle(): void { Equalizer.setEnabled(!Equalizer.enabled); }
        function enable(on: bool): void { Equalizer.setEnabled(on); }
        function preset(name: string): void { Equalizer.applyPreset(name); }
        function mono(on: bool): void { Equalizer.setMono(on); }   // 6.79: L + R mixed into both
        function status(): string { return JSON.stringify({ enabled: Equalizer.enabled, mono: Equalizer.mono, preset: Equalizer.preset, target: Equalizer.target, gains: Equalizer.gains }); }
    }

    IpcHandler {
        target: "shell"
        function reload(): void { Quickshell.reload(false); }
        // Debug: which panel is open (qs -c hoangducdt ipc call shell state)
        function state(): string { return JSON.stringify({ openPanel: ShellState.openPanel, settingsOpen: ShellState.settingsOpen, syspanelPage: ShellState.syspanelPage, openedByHover: ShellState.openedByHover, barHovers: ShellState.barHovers, panelHovers: ShellState.panelHovers }); }
        function syspanel(page: string): void { ShellState.openSyspanel(page); }
        function network(mode: string): void { ShellState.openNetwork(mode); }
        function ai(): void { ShellState.toggle("ai", ""); }
        function voice(): void { Voice.toggle(); }   // start/stop voice input (the AI panel types what you said)
        // ask the AI panel (current chat, current provider) and show it
        function aiAsk(text: string): string {
            if (!Ai.enabled) return "off";   // Settings → Features (audit 5 R4#1)
            if (text.startsWith("/") && Ai.runSlash(text)) return "ok";   // /new, /cwd …
            if (Ai.streaming) return "busy";
            if (ShellState.openPanel !== "ai") ShellState.toggle("ai", "");
            Ai.send(text, undefined);   // (keeps @files the user queued)
            return "ok";
        }
        function trayMenu(index: int): void { ShellState.trayMenuRequested(index); }
        function settings(): void { ShellState.settingsOpen = !ShellState.settingsOpen; }
        function settingsSearch(q: string): void { ShellState.settingsQuery = q; ShellState.settingsOpen = true; }
        function settingsPage(label: string): void { ShellState.settingsPage = label; ShellState.settingsOpen = true; }
        function dashboard(): void { ShellState.toggle("dashboard", ""); }
        function quickactions(): void { ShellState.toggle("quickactions", ""); }
        // ("settings" is not a panel: the Settings drawer has its own flag — as a panel name it left a
        // phantom openPanel that made the next hover-opened panel count as pinned)
        function toggle(panel: string): void {
            if (panel === "settings") ShellState.settingsOpen = !ShellState.settingsOpen;
            else if (panel === "syspanel") ShellState.openSyspanel("main");
            else ShellState.toggle(panel, "");
        }
    }

    IpcHandler {
        target: "config"
        // value is JSON, e.g.: qs -c hoangducdt ipc call config set bar.workspaces.face '"pacman"'
        // (one argument: quote JSON with spaces; a list needs a leading space, qs splits "[…" — lib/ipcset.js)
        function set(path: string, value: string): string {
            const r = IpcSet.parseValue(value, Config.get(path, null));
            if (!r.ok) return r.error;
            const bad = IpcSet.checkKey(path, r.value, Defaults.DEFAULTS, p => Config.get(p, null));
            if (bad) return bad;
            Config.set(path, r.value);
            return "ok";
        }
        function get(path: string): string { return JSON.stringify(Config.get(path, null)); }
        // 6.91: a version of config.json now (state dir, config-backups/); the versions, newest first;
        // restore one by its name (the current config is kept as a version first)
        function backup(): string { return ConfigBackup.backup() ? "ok" : "busy"; }
        function backups(): string { return ConfigBackup.list.map(b => b.file).join("\n"); }
        function restore(name: string): string { return ConfigBackup.restore(name) || "ok"; }
    }

    IpcHandler {
        target: "theme"
        function setStyle(name: string): string {
            if (Styles.names().indexOf(name) < 0)
                return "unknown style; choose: " + Styles.names().join(", ");
            Config.set("appearance.style", name);
            return "ok";
        }
        function setMode(mode: string): void { Config.set("appearance.mode", mode === "light" ? "light" : "dark"); }
        function styles(): string { return Styles.names().join(", "); }
    }
}
