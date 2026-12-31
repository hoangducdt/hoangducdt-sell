//@ pragma UseQApplication
//@ pragma Env QS_NO_RELOAD_POPUP=1
//@ pragma Env QSG_RENDER_LOOP=basic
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
import "modules/dictation"
import "modules/desktop"
import "modules/dock"
import "modules/widgets"
import "modules/colorpick"
import "modules/ocrtranslate"
import "modules/magnifier"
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
        void [Idle.active, NightLight.enabled, Polkit.active, Brightness.available, BtAgent.active, Equalizer.enabled, MicClean.enabled, MediaPause.on, MediaTimer.active, NiriConf.dir, Recorder.available, Updates.enabled, Battery.present, GameMode.active, Focus.active, Welcome.ready, NextSteps.steps, Usage.enabled, Drives.listed, DisplayProfiles.key, SysLook.wantDefaultIcons, Events.remindMinutes, AutoMode.planned, Alarms.anyOn, Breaks.on, Trash.autoDays, WinSession.autoRestore, Notes.loaded, DiskWarn.on, DriveHealth.on, NetUsage.on, Crashes.on, Sticky.on, MemPressure.on, VpnExtra.loaded, AutoRotate.available, Hooks.ready, Undo.ready, ConfigBackup.ready, AutoLocation.on, LocalSend.receiveOn, Rgb.enabled, GameProfiles.key, DockerAuto.running, SysInfo.record];
    }

    Background {}
    WidgetHost {}
    WidgetEditor {}
    ColorPickOverlay {}
    LazyLoader { active: OcrTranslate.image !== ""; OcrTranslateOverlay {} }
    LazyLoader { active: Magnifier.image !== ""; MagnifierOverlay {} }
    LazyLoader { active: Screenshot.annotateFile !== ""; Annotate {} }
    Bar {}
    Dock {}
    Toasts {}
    UndoBar {}
    Osd {}
    LazyLoader { active: Osk.open; OskPanel {} }
    LazyLoader { active: Dictation.shown; DictationPill {} }
    HudWindow {}
    LazyLoader { active: GameHud.deskOpen; GameDesk {} }
    LazyLoader { active: Couch.open; CouchMode {} }
    LazyLoader { active: (GameProfiles.crosshair?.enabled ?? Config.get("crosshair.enabled", false)) === true; Crosshair {} }
    LazyLoader { active: Notes.popped; NotesWindow {} }
    WallpaperPicker {}
    Launcher {}
    LazyLoader { active: Features.on(Config.get("features", {}), "dashboard"); Dashboard {} }
    TrayDrawer {}
    BarInfoDrawer {}
    Corners {}
    EdgeHints {}
    Switcher { id: switcher }
    DockMenu {}
    DockPopup {}
    LazyLoader { active: Config.get("dock.windowPreviews", true) === true; DockWindows {} }
    LazyLoader { active: Config.get("bar.taskbar.previews", true) === true; BarWindows {} }
    CastMenu {}
    WsRename {}
    WinMenu {}
    BarMenu {}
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

    IpcHandler {
        target: "phone"
        function send(payload: string): string { return KdeConnect.send("", payload) || "ok"; }
        function sendClipboard(): void { KdeConnect.sendClipboard(""); }
        function ring(id: string): string { return KdeConnect.find(id, "ring") || "ok"; }
        function ping(id: string): string { return KdeConnect.find(id, "ping") || "ok"; }
    }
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

    IpcHandler {
        target: "window"
        function cwd(): string { const d = WindowCwd.dir || WindowCwd.home; WindowCwd.refresh(); return d; }
        function terminal(): void { WindowCwd.terminal(); }
    }

    IpcHandler {
        target: "a11y"
        function orca(): void { A11y.toggleOrca(); }
    }

    IpcHandler {
        target: "magnifier"
        function toggle(): void { Magnifier.toggle(); }
        function state(): string { return JSON.stringify(Magnifier.snapshot()); }
    }

    IpcHandler {
        target: "notes"
        function popout(): void { Notes.popout(); }
    }

    IpcHandler {
        target: "aiusage"
        function state(): string { return AiUsage.state(); }
        function refresh(): void { AiUsage.acquire(); AiUsage.refresh(); AiUsage.release(); }
    }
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
        target: "couch"
        function toggle(): void { Couch.toggle(); }
        function nav(step: string): void { if (["up", "down", "left", "right", "select", "back", "close"].indexOf(step) >= 0) Couch.nav(step); }
        function state(): string { return JSON.stringify({ open: Couch.open, index: Couch.index, armed: Couch.armed, count: Couch.count, gameFocused: Couch.gameFocused }); }
    }
    IpcHandler {
        target: "gamehud"
        function toggle(): void { GameHud.toggle(); }
        function on(): void { GameHud.on(); }
        function off(): void { GameHud.off(); }
        function reset(): void { GameHud.reset(); }
        function desk(): void { GameHud.deskOpen = !GameHud.deskOpen; }
        function info(): string { const st = GameHud.measure(); return JSON.stringify({ visible: GameHud.visible, layer: GameHud.layerState, source: GameHud.source, stat: st ? Object.assign({}, st, { ft: st.ft.length }) : null, hw: GameHud.hw }); }
    }

    IpcHandler {
        target: "media"
        function playPause(): void { Media.playPause(); }
        function next(): void { Media.next(); }
        function prev(): void { Media.prev(); }
        function nextPlayer(): void { Media.cyclePlayer(1); }
        function prevPlayer(): void { Media.cyclePlayer(-1); }
        function pinPlayer(): void { Media.togglePin(); }
        function sleepTimer(when: string): string { return (when === "track" ? MediaTimer.endOfTrack() : MediaTimer.set(parseFloat(when))) ? "ok" : "bad: minutes (1…1440) or track (needs a player with a known length)"; }
        function sleepCancel(): void { MediaTimer.cancel(); }
        function sleepStatus(): string { return JSON.stringify({ plan: MediaTimer.plan, left: MediaTimer.left, fading: MediaTimer.fading }); }
    }

    IpcHandler {
        target: "wallpaper"
        function set(path: string): void { Wallpaper.trySet(path); }
        function next(): void { Wallpaper.next(); }
        function current(): string { return Wallpaper.current; }
        function resolution(screens: string, value: string): string {
            let v;
            try { v = JSON.parse(value); } catch (e) { return "bad value: " + e.message; }
            ScaledVideos.setChoice(screens ? screens.split(",") : [], v);
            return "ok";
        }
        function status(): string { return JSON.stringify({ playback: Wallpaper.playback, scaled: { choice: ScaledVideos.choice, working: ScaledVideos.working, queue: ScaledVideos.queue.length, failed: Object.keys(ScaledVideos.done).filter(k => ScaledVideos.done[k] === false) } }); }
        function toggle(): void { ShellState.toggle("wallpaper", ""); }
        function onlineLoad(source: string, query: string): void { OnlineWalls.load(source, query); }
        function onlineMore(): void { OnlineWalls.more(); }
        function onlineList(): string { return JSON.stringify({ source: OnlineWalls.source, busy: OnlineWalls.busy, error: OnlineWalls.error, next: OnlineWalls.next, dir: OnlineWalls.dir, states: OnlineWalls.states, items: OnlineWalls.items }); }
        function onlineGet(index: int, apply: string): void { const it = OnlineWalls.items[index]; if (it) OnlineWalls.download(it, apply === "1"); }
    }

    IpcHandler {
        target: "launcher"
        function toggle(): void { ShellState.openPanel === "launcher" ? ShellState.close() : ShellState.openLauncher(""); }
        function open(prefix: string): void { ShellState.openLauncher(prefix); }
        function dmenu(folder: string, prompt: string): void { Dmenu.start(folder, prompt); }
    }

    IpcHandler {
        target: "sticky"
        function toggle(): void { Sticky.toggleFocused(); }
        function list(): string { return JSON.stringify((Niri.windows ?? []).filter(w => Sticky.has(w)).map(w => ({ id: w.id, app_id: w.app_id, title: w.title }))); }
    }

    IpcHandler {
        target: "breaks"
        function now(): void { Breaks.start(["eyes"]); }
        function skip(): void { Breaks.finish(); }
    }

    IpcHandler {
        target: "snippets"
        function copy(key: string): bool { return Snippets.copyKey(key); }
        function toggle(): void { ShellState.openPanel === "launcher" ? ShellState.close() : ShellState.openLauncher("&"); }
    }
    IpcHandler {
        target: "clipboard"
        function toggle(): void { ShellState.openPanel === "launcher" ? ShellState.close() : ShellState.openLauncher(";"); }
        function pause(): void { Clipboard.setPaused(true); }
        function resume(): void { Clipboard.setPaused(false); }
        function togglePause(): void { Clipboard.setPaused(!Clipboard.paused); }
    }

    IpcHandler {
        target: "mirror"
        function toggle(): void { ScreenMirror.toggle(); }
        function start(from: string, to: string): string { return ScreenMirror.start(from, to); }
        function stop(): void { ScreenMirror.stop(); }
        function state(): string { return JSON.stringify({ running: ScreenMirror.running, from: ScreenMirror.from, to: ScreenMirror.to, available: ScreenMirror.available }); }
    }
    IpcHandler {
        target: "osk"
        function toggle(): void { Osk.toggle(); }
    }
    IpcHandler {
        target: "touchpad"
        function toggle(): void { NiriConf.set("input.touchpad.off", NiriConf.inputCfg?.touchpad?.off === true ? null : true); }
    }
    IpcHandler {
        target: "brightness"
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
        function translate(): void { OcrTranslate.start(); }
        function annotate(path: string): void { Screenshot.annotate(path); }
        function edit(): void { Screenshot.editLatest(); }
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
        function switchUser(): string { return Session.switchUser(); }
    }

    IpcHandler {
        target: "powertimer"
        function set(action: string, minutes: string): string { return PowerTimer.set(action, parseFloat(minutes)) ? "ok" : "bad action or minutes (1…1440)"; }
        function cancel(): void { PowerTimer.cancel(); }
        function pause(): void { PowerTimer.pause(); }
        function resume(): void { PowerTimer.resume(); }
        function open(): void { ShellState.quickPower = true; if (ShellState.openPanel !== "quickactions") ShellState.toggle("quickactions", ""); }
        function status(): string { return JSON.stringify({ plan: PowerTimer.plan, remaining: PowerTimer.remaining }); }
    }

    IpcHandler {
        target: "bootsplash"
        function build(): void { BootSplash.build(); }
        function status(): string { return JSON.stringify({ current: BootSplash.current, themes: BootSplash.themes.map(t => t.name + ":" + t.frames.length), busy: BootSplash.busy, built: BootSplash.builtFrames.length, mb: BootSplash.builtMB, message: BootSplash.message }); }
    }

    IpcHandler {
        target: "login"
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
        function caffeineFor(minutes: string): string { const m = parseInt(minutes); if (!(m >= 0)) return "bad minutes"; Idle.setCaffeine(true, m); return "ok"; }
    }

    IpcHandler {
        target: "notifs"
        function state(): string { return JSON.stringify(Notifs.state()); }
        function toggleDnd(): void { Notifs.toggleDnd("key"); }
        function dndFor(choice: string): string { if (choice === "morning") { Notifs.setDndFor("morning", "key"); return "ok"; } const m = parseInt(choice); if (!(m > 0)) return "bad: minutes or morning"; Notifs.setDndFor(m, "key"); return "ok"; }
        function clear(): void { Notifs.clear(); }
        function activateLatest(): void { Notifs.activateLatest(); }
        function dismissLatest(): void { Notifs.dismissLatest(); }
        function action(n: string): string { return Notifs.actionLatest(n) ? "ok" : "none"; }
        function copyCode(): void { Notifs.copyLatestCode(); }
    }

    IpcHandler {
        target: "lock"
        function lock(): void { ShellState.lock(); }
        function preview(): void { lockScreen.togglePreview(); }
        function edit(): void { lockScreen.editLayout(); }
    }

    IpcHandler {
        target: "widgets"
        function edit(): void {
            const out = Niri.workspaces.find(w => w.is_focused)?.output ?? (Quickshell.screens[0]?.name ?? "");
            Widgets.editing ? Widgets.stopEdit() : Widgets.startEdit(out);
        }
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
        function pause(): void { Recorder.setPaused(true); }
        function resume(): void { Recorder.setPaused(false); }
        function togglePause(): void { Recorder.togglePause(); }
        function status(): string { return JSON.stringify({ recording: Recorder.recording, paused: Recorder.paused, replaying: Recorder.replaying }); }
        function discard(): void { Recorder.discard(); }
        function saveReplay(): void { Recorder.saveReplay(); }
    }

    IpcHandler {
        target: "eq"
        function toggle(): void { Equalizer.setEnabled(!Equalizer.enabled); }
        function enable(on: bool): void { Equalizer.setEnabled(on); }
        function preset(name: string): void { Equalizer.applyPreset(name); }
        function mono(on: bool): void { Equalizer.setMono(on); }
        function status(): string { return JSON.stringify({ enabled: Equalizer.enabled, mono: Equalizer.mono, preset: Equalizer.preset, target: Equalizer.target, gains: Equalizer.gains }); }
    }

    IpcHandler {
        target: "dictation"
        function toggle(): void { Dictation.toggle(); }
        function start(): void { Dictation.start(); }
        function stop(): void { Dictation.stop(); }
        function cancel(): void { Dictation.cancel(); }
        function status(): string { return JSON.stringify({ phase: Dictation.phase, target: Dictation.target, message: Dictation.message, wtype: Osk.available }); }
    }

    IpcHandler {
        target: "micclean"
        function toggle(): void { MicClean.setEnabled(!MicClean.enabled); }
        function enable(on: bool): void { MicClean.setEnabled(on); }
        function status(): string { return JSON.stringify({ enabled: MicClean.enabled, running: MicClean.running, target: MicClean.target, activeTarget: MicClean.activeTarget, sources: MicClean.sourceNames, error: MicClean.error }); }
    }

    IpcHandler {
        target: "shell"
        function reload(): void { Quickshell.reload(false); }
        function state(): string { return JSON.stringify({ openPanel: ShellState.openPanel, settingsOpen: ShellState.settingsOpen, syspanelPage: ShellState.syspanelPage, openedByHover: ShellState.openedByHover, barHovers: ShellState.barHovers, panelHovers: ShellState.panelHovers }); }
        function syspanel(page: string): void { ShellState.openSyspanel(page); }
        function network(mode: string): void { ShellState.openNetwork(mode); }
        function ai(): void { ShellState.toggle("ai", ""); }
        function voice(): void { Voice.toggle(); }
        function aiAsk(text: string): string {
            if (!Ai.enabled) return "off";
            if (text.startsWith("/") && Ai.runSlash(text)) return "ok";
            if (Ai.streaming) return "busy";
            if (ShellState.openPanel !== "ai") ShellState.toggle("ai", "");
            Ai.send(text, undefined);
            return "ok";
        }
        function trayMenu(index: int): void { ShellState.trayMenuRequested(index); }
        function settings(): void { ShellState.settingsOpen = !ShellState.settingsOpen; }
        function settingsSearch(q: string): void { ShellState.settingsQuery = q; ShellState.settingsOpen = true; }
        function settingsPage(label: string): void { ShellState.settingsPage = label; ShellState.settingsOpen = true; }
        function dashboard(): void { ShellState.toggle("dashboard", ""); }
        function quickactions(): void { ShellState.toggle("quickactions", ""); }
        function toggle(panel: string): void {
            if (panel === "settings") ShellState.settingsOpen = !ShellState.settingsOpen;
            else if (panel === "syspanel") ShellState.openSyspanel("main");
            else ShellState.toggle(panel, "");
        }
    }

    IpcHandler {
        target: "config"
        function set(path: string, value: string): string {
            const r = IpcSet.parseValue(value, Config.get(path, null));
            if (!r.ok) return r.error;
            const bad = IpcSet.checkKey(path, r.value, Defaults.DEFAULTS, p => Config.get(p, null));
            if (bad) return bad;
            Config.set(path, r.value);
            return "ok";
        }
        function get(path: string): string { return JSON.stringify(Config.get(path, null)); }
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
