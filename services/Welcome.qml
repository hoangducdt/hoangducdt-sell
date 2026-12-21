pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/welcome.js" as W
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property string head: ""
    property string prev: ""
    property bool ready: false

    Process {
        id: probe
        running: true
        command: ["sh", "-c", 'git -C "$1" rev-parse --short HEAD 2>/dev/null; [ -f "$2" ] && echo @config; true', "sh", Quickshell.shellDir, Paths.configFile]
        stdout: StdioCollector {
            onStreamFinished: {
                const lines = text.split("\n");
                root.probed = { head: (lines[0] || "").trim(), hasConfig: lines.indexOf("@config") >= 0 };
                root.decide();
            }
        }
    }
    property var probed: null
    property bool stateRead: false

    function decide(): void {
        if (!probed || !stateRead || ready) return;
        const seen = W.parseState(store.text());
        const d = W.decide(seen, probed.head, probed.hasConfig);
        head = probed.head;
        prev = d.state ? d.state.prev : (seen ? seen.prev : "");
        ready = true;
        if (d.state) store.setText(JSON.stringify(d.state) + "\n");
        if (d.show) { pending = d.show; later.start(); }
    }
    property string pending: ""
    Timer { id: later; interval: 4000; onTriggered: { notify.command = Proc.run(root.pending === "welcome" ? root.welcomeCmd() : root.updatedCmd()); notify.running = true; } }

    function welcomeCmd(): var {
        return ["notify-send", "-a", Proc.APP, "-i", "preferences-desktop", "-u", "critical",
                "-A", "keys=" + I18n.tr("Bảng phím tắt"), "-A", "settings=" + I18n.tr("Cài đặt"),
                I18n.tr("Chào mừng đến Hoàng Đức Sell"),
                I18n.tr("Xem mọi phím tắt (Mod+/) hoặc mở Cài đặt để chỉnh theo ý bạn.")];
    }
    function updatedCmd(): var {
        return ["notify-send", "-a", Proc.APP, "-i", "system-software-update",
                "-A", "news=" + I18n.tr("Có gì mới"),
                I18n.tr("Shell đã được cập nhật"), I18n.tr("Phiên bản %1. Xem các thay đổi ở Cài đặt → Giới thiệu.").arg(root.head)];
    }
    function openAbout(): void { ShellState.settingsPage = "Giới thiệu"; ShellState.settingsOpen = true; }

    Process {
        id: notify
        stdout: StdioCollector {
            onStreamFinished: {
                const a = text.trim();
                if (a === "keys") ShellState.toggle("cheatsheet", "");
                else if (a === "settings") ShellState.settingsOpen = true;
                else if (a === "news") root.openAbout();
            }
        }
    }

    FileView {
        id: store
        path: Paths.stateDir + "/welcome.json"
        printErrors: false
        atomicWrites: true
        blockLoading: true
        onLoaded: { root.stateRead = true; root.decide(); }
        onLoadFailed: { root.stateRead = true; root.decide(); }
    }
}
