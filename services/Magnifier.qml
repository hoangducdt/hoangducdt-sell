pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/magnifier.js" as M
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property bool open: false
    property string image: ""
    property string screenName: ""
    property bool blank: false
    property real zoom: 2
    property string mode: "full"
    property bool invert: false
    property bool contrast: false
    property int seq: 0
    property real askedAt: 0
    property int openMs: 0
    onOpenChanged: ShellState.magnified = open

    function toggle(): void { if (open) close(); else start(ShellState.openPanel !== ""); }
    function later(): void { start(true); }
    function start(wait: bool): void {
        if (open || shooter.running || ShellState.locked || Polkit.active) return;
        const s = M.start(Config.get("magnifier", ({})));
        zoom = s.zoom; mode = s.mode; invert = s.invert; contrast = s.contrast;
        askedAt = Date.now();
        openMs = 0;
        open = true;
        delay.interval = wait ? 500 : 0;
        ShellState.close();
        delay.restart();
    }
    function close(): void {
        if (!open) return;
        delay.stop();
        open = false;
        drop(image);
        image = "";
        blank = false;
        if (Config.get("magnifier.remember", false) !== true) return;
        for (const c of M.changes(Config.get("magnifier", ({})), { zoom, mode, invert, contrast })) Config.set("magnifier." + c[0], c[1]);
    }
    function refresh(): void {
        if (!open || blank || image === "") return;
        blank = true;
        delay.interval = 100;
        delay.restart();
    }
    function shown(): void {
        blank = false;
        if (openMs === 0) openMs = Date.now() - askedAt;
    }
    function drop(file: string): void { if (file) Quickshell.execDetached(["rm", "-f", "--", file]); }
    function failed(): void {
        close();
        Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Không chụp được màn hình cho kính lúp"), "", { icon: "zoom_in" }));
    }
    function snapshot(): var { return { open, shown: image !== "" && !blank, screen: screenName, zoom, mode, invert, contrast, openMs }; }

    Timer {
        id: delay
        onTriggered: {
            if (root.image === "") root.screenName = Niri.focusedOutput || (Quickshell.screens[0]?.name ?? "");
            shooter.file = M.shotFile(Paths.runtimeDir, ++root.seq);
            shooter.command = M.shotArgv(Paths.runtimeDir, shooter.file, root.screenName);
            shooter.running = true;
        }
    }
    Process {
        id: shooter
        property string file: ""
        onExited: code => {
            if (!root.open) root.drop(file);
            else if (code !== 0) root.failed();
            else root.image = file;
        }
    }
    Connections {
        target: Quickshell
        function onScreensChanged(): void { if (root.image !== "" && !Quickshell.screens.some(s => s.name === root.screenName)) root.close(); }
    }
    Connections {
        target: ShellState
        function onLockedChanged(): void { if (ShellState.locked) root.close(); }
        function onOpenPanelChanged(): void { if (ShellState.openPanel !== "") root.close(); }
        function onSettingsOpenChanged(): void { if (ShellState.settingsOpen) root.close(); }
    }
    Connections { target: Polkit; function onActiveChanged(): void { if (Polkit.active) root.close(); } }
}
