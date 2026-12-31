pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/proc.js" as Proc
import "../lib/maintenance.js" as Mt
import "../lib/launcher.js" as L

Singleton {
    id: root

    readonly property string script: Quickshell.shellDir + "/scripts/cpu-power.sh"
    property string state: ""
    property real watts: -1
    readonly property bool counter: state !== "" && state !== "none"
    readonly property bool wanted: SysInfo.needPower && !Idle.screensOff
    readonly property bool usable: state === "ok" || state === "old"

    readonly property bool listening: wanted && usable
    onWantedChanged: if (wanted && !usable) check()
    onListeningChanged: { link.connected = listening; if (!listening) watts = -1; }
    function check(): void { if (!probe.running) probe.running = true; }
    function install(): void {
        Quickshell.execDetached(Mt.inTerminal(Config.terminal(), I18n.tr("Xong — Enter để đóng cửa sổ này."), ["sudo", "bash", root.script, "install"], L.terminalArgv));
        watchInstall.tries = 100;
    }

    readonly property bool offer: GameHud.cfg.enabled && GameHud.cfg.blocks.indexOf("cpu") >= 0 && (state === "missing" || state === "old")
    onOfferChanged: if (offer) askLater.restart()
    Component.onCompleted: check()

    Process {
        id: probe
        command: ["bash", root.script, "status"]
        stdout: StdioCollector { onStreamFinished: root.state = text.trim() }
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
        parser: SplitParser { onRead: line => { if (/^\d{1,5}$/.test(line)) root.watts = Number(line); } }
        onConnectionStateChanged: if (!connected) root.watts = -1
    }
    Timer {
        interval: 3000
        repeat: true
        running: root.listening && !link.connected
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
