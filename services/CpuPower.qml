pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property string script: Quickshell.shellDir + "/scripts/cpu-power.sh"
    readonly property bool packaged: script.startsWith("/usr/")
    readonly property bool fixable: state === "broken" || packaged && (state === "missing" || state === "old")
    readonly property string command: Proc.quoted(Quickshell.shellDir + "/scripts/install.sh") + " --groups none --no-services"
    property string state: ""
    property string version: ""
    property real watts: -1
    property int fails: 0
    readonly property bool counter: state !== "" && state !== "none"
    readonly property bool wanted: SysInfo.needPower && !Idle.screensOff
    readonly property bool usable: state === "ok" || state === "old"

    readonly property bool listening: wanted && usable
    onWantedChanged: if (wanted && !usable) check()
    onListeningChanged: { fails = 0; link.connected = listening; if (!listening) watts = -1; }
    function check(): void { if (!probe.running) probe.running = true; }
    function install(): void {
        if (!fixable || setup.running) return;
        setup.command = ["pkexec"].concat(state === "broken" ? ["/usr/bin/systemctl", "enable", "--now", "hoangducdt-cpu-power.socket"] : ["/usr/bin/bash", script, "install"]);
        setup.running = true;
    }
    function copyCommand(): void {
        Clipboard.copyText(root.command);
        watchInstall.tries = 100;
    }

    readonly property bool offer: GameHud.cfg.enabled && GameHud.cfg.blocks.indexOf("cpu") >= 0 && !GameMode.active && version !== "" && Config.get("gameHud.powerAsked", "") !== version && (state === "missing" || state === "old" || state === "broken")
    onOfferChanged: if (offer) askLater.restart()
    Component.onCompleted: check()

    Process {
        id: setup
        onExited: root.check()
    }
    Process {
        id: probe
        command: ["bash", "-c", 'bash "$0" version; bash "$0" status', root.script]
        stdout: StdioCollector { onStreamFinished: { const l = text.trim().split("\n"); root.version = l[0] ?? ""; root.state = l[1] ?? ""; } }
    }
    Timer {
        id: watchInstall
        property int tries: 0
        interval: 3000
        repeat: true
        running: tries > 0
        onTriggered: { tries = root.state === "ok" ? 0 : tries - 1; if (tries > 0) root.check(); }
    }
    Socket {
        id: link
        path: "/run/hoangducdt-cpu-power.sock"
        parser: SplitParser { onRead: line => { if (/^\d{1,5}$/.test(line)) { root.watts = Number(line); root.fails = 0; } } }
        onConnectionStateChanged: if (!connected) root.watts = -1
    }
    Timer {
        id: again
        interval: Proc.restartPlan({ fails: root.fails }, 0, { base: 3000, cap: 60000 }).delay
        running: root.listening && !link.connected
        onTriggered: { root.fails++; link.connected = true; Qt.callLater(() => { if (root.listening && !link.connected) again.restart(); }); }
    }

    Timer {
        id: askLater
        interval: 20000
        onTriggered: if (root.offer && !asked.running) asked.running = true
    }
    Process {
        id: asked
        command: Proc.notifyArgv(I18n.tr("Game HUD: hiện công suất CPU"), root.state === "missing" ? I18n.tr("Cần cài một dịch vụ đo nhỏ.") : I18n.tr("Dịch vụ đo cần cập nhật."), { icon: "input-gaming", actions: ["open=" + I18n.tr("Xem cách làm")] })
        stdout: StdioCollector { onStreamFinished: { if (text.trim() === "open") { ShellState.settingsPage = "Gaming"; ShellState.settingsOpen = true; } } }
        onExited: code => { if (code === 0) Config.set("gameHud.powerAsked", root.version); }
    }
}
