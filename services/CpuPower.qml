pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property string script: Quickshell.shellDir + "/scripts/cpu-power.sh"
    property string state: ""
    property real watts: -1
    property bool installing: false
    property string error: ""
    readonly property bool counter: state !== "" && state !== "none"
    readonly property bool wanted: SysInfo.needPower && !Idle.screensOff
    readonly property bool usable: state === "ok" || state === "old"

    onWantedChanged: { if (wanted) { if (!usable) check(); } else drop(); }
    function check(): void { if (!probe.running) probe.running = true; }
    function drop(): void { link.connected = false; watts = -1; }
    function install(): void { if (!installing) { error = ""; installing = true; setup.running = true; } }

    readonly property bool offer: GameHud.cfg.enabled && GameHud.cfg.blocks.indexOf("cpu") >= 0 && (state === "missing" || state === "old")
    onOfferChanged: if (offer) askLater.restart()
    Component.onCompleted: check()

    Process {
        id: probe
        command: ["bash", root.script, "status"]
        stdout: StdioCollector { onStreamFinished: root.state = text.trim() }
    }
    Process {
        id: setup
        command: ["pkexec", "bash", root.script, "install"]
        stderr: StdioCollector { id: setupErr }
        onExited: code => {
            root.installing = false;
            if (code !== 0 && code !== 126) root.error = setupErr.text.trim().split("\n").pop();
            root.check();
        }
    }
    Socket {
        id: link
        path: "/run/hoangducdt-cpu-power.sock"
        parser: SplitParser { onRead: line => { if (/^\d{1,5}$/.test(line)) root.watts = Number(line); } }
        onConnectionStateChanged: if (!connected) root.watts = -1
    }
    Timer {
        interval: 3000
        repeat: true
        triggeredOnStart: true
        running: root.wanted && root.usable && !link.connected
        onTriggered: link.connected = true
    }

    Timer {
        id: askLater
        interval: 20000
        onTriggered: if (root.offer && !GameMode.active && !asked.running && Config.get("gameHud.powerAsked", false) !== true) asked.running = true
    }
    Process {
        id: asked
        command: Proc.notifyArgv(I18n.tr("Game HUD: hiện công suất CPU"), I18n.tr("Cần cài một dịch vụ đo nhỏ, hỏi mật khẩu một lần."), { icon: "input-gaming", actions: ["install=" + I18n.tr("Cài")] })
        stdout: StdioCollector { onStreamFinished: { if (text.trim() === "install") root.install(); } }
        onExited: Config.set("gameHud.powerAsked", true)
    }
}
