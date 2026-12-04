pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/nextsteps.js" as N

// What the installer couldn't do by itself (a Microsoft sign-in, the rclone drive — 4.16.1): ids
// in hoangducdt-dot's state folder, shown in Settings → About; a notification at start while some
// are left. Ids only in the file: the commands are built here (lib/nextsteps.js).
Singleton {
    id: root

    property string content: ""
    // found here too: quickshell built on another Qt (it may crash) — shown while that holds
    property var qt: null
    readonly property var steps: N.parse(content + (qt ? "\nquickshell-rebuild" : ""))
    property bool told: false
    onStepsChanged: if (!told && steps.length) { told = true; later.start(); }

    function done(id: string): void {
        content = N.without(content, id);
        file.setText(content);
    }

    FileView {
        id: file
        path: Paths.stateHome + "/hoangducdt-dot/next-steps"
        printErrors: false
        watchChanges: true
        onFileChanged: reload()
        onLoaded: root.content = text()
        onLoadFailed: root.content = ""
    }
    // (the installer may have noted it: dropped once the two match again)
    Process {
        id: qtCheck
        running: true
        command: ["sh", "-c", "b=$(readlink -f /usr/bin/quickshell) && tr -c '[:print:]' '\\n' < \"$b\" | grep -xE -m1 '6\\.[0-9]+\\.[0-9]+'; echo ---; pacman -Q qt6-base 2>&1"]
        stdout: StdioCollector {
            onStreamFinished: {
                const [built, pkg] = text.split("---\n");
                root.qt = N.qtMismatch(built, pkg);
                if (!root.qt && root.content.split("\n").indexOf("quickshell-rebuild") >= 0) root.done("quickshell-rebuild");
            }
        }
    }
    Timer { id: later; interval: 6000; onTriggered: notify.running = true }
    Process {
        id: notify
        command: ["notify-send", "-a", I18n.tr("Hoàng Đức Sell"), "-i", "dialog-information", "-A", "open=" + I18n.tr("Cài đặt"),
                  I18n.tr("Còn việc cần làm sau khi cài"), root.steps.map(s => "• " + I18n.tr(s.title)).join("\n") + "\n" + I18n.tr("Xem Cài đặt → Giới thiệu → Việc còn lại sau khi cài.")]
        stdout: StdioCollector {
            onStreamFinished: if (text.trim() === "open") { ShellState.settingsPage = "Giới thiệu"; ShellState.settingsOpen = true; }
        }
    }
}
