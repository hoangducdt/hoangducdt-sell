pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/couch.js" as C
import "../lib/gamepad.js" as Pad
import "../lib/gamemode.js" as GM

// 6.151: couch mode (docs/6.151-couch-mode.md) — a full-screen menu (modules/couch/CouchMode.qml) driven by
// the gamepad: quick tiles (volume, lock, sleep, power off) and the game library (services/Games.qml).
// Opened by a gamepad combo set to "Chế độ sofa" (services/Gamepads.qml), `qs ipc call couch toggle`.
// Never while a game has the focus: the pad belongs to the game then (and the menu closes when one takes it).
Singleton {
    id: root

    property bool open: false
    property int index: 0
    property string armed: ""            // a tile that ends the session, pressed once: the next press runs it
    readonly property int cols: 4
    readonly property var quick: C.QUICK
    readonly property var games: Games.list
    readonly property int count: quick.length + games.length
    readonly property var current: index < quick.length ? quick[index] : games[index - quick.length]

    // a game focused: its app id among the game-mode apps (gameMode.apps) or the games with a profile (6.147)
    readonly property string focusedApp: Niri.focusedWindow?.app_id ?? ""
    readonly property bool gameFocused: GM.matchApp(focusedApp, GM.autoSettings(Config.get("gameMode", ({}))).apps)
                                        || GM.matchApp(focusedApp, Object.keys(Config.get("gameProfiles", ({}))))
    onGameFocusedChanged: if (gameFocused) open = false

    function toggle(): void {
        if (open) { open = false; return; }
        if (gameFocused) return;
        index = 0; armed = ""; st = C.STATE0;
        Games.ensure();
        open = true;
    }
    function close(): void { open = false; }

    // a pad's js event (lib/gamepad.js parseEvent) with its button / axis map (jsMap)
    property var st: C.STATE0
    function input(ev: var, map: var): void {
        if (!open || gameFocused || !ev || ev.init) return;
        const inp = ev.kind === "button" ? { button: Pad.CONTROL[(map.buttons || [])[ev.number]], down: !!ev.value }
                                         : { axis: Pad.AXIS[(map.axes || [])[ev.number]], v: ev.value / 32767 };
        const r = C.step(st, inp), was = st.held;
        st = r.s;
        for (const a of r.out) nav(a);
        if (st.held !== was) { repeat.fast = false; repeat.restart(); }   // (a stick sends events all the time: only a new direction restarts)
    }
    // the steps (also from the keyboard: arrows, Enter, Esc / Backspace)
    function nav(a: string): void {
        if (a === "close") { close(); return; }
        if (a === "back") { if (armed) armed = ""; else close(); return; }
        if (a === "select") { activate(); return; }
        const i = C.move(index, a, count, cols);
        if (i !== index) { index = i; armed = ""; }
    }
    // a direction held: steps again after 450 ms, then every 140 ms
    Timer {
        id: repeat
        interval: fast ? 140 : 450
        property bool fast: false
        repeat: true
        running: root.open && root.st.held !== ""
        onTriggered: { fast = true; root.nav(root.st.held); }
    }

    function activate(): void {
        const t = current;
        if (!t) return;
        if (index >= quick.length) { Games.launch(t); close(); return; }
        if (t.confirm && armed !== t.id) { armed = t.id; return; }
        armed = "";
        switch (t.id) {
        case "vol-down": Audio.down(); break;
        case "vol-up": Audio.up(); break;
        case "mute": Audio.toggleMute(); break;
        case "lock": close(); Session.run("lock"); break;
        case "suspend": close(); Session.run("suspend"); break;
        case "poweroff": close(); Session.run("poweroff"); break;
        case "bigpicture": close(); LoginEnv.launch({ command: ["xdg-open", "steam://open/bigpicture"], workingDirectory: Quickshell.env("HOME") }); break;
        case "close": close(); break;
        }
    }
}
