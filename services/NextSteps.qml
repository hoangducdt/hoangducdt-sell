pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/nextsteps.js" as N
import "../lib/proc.js" as Proc

// What the installer couldn't do by itself (a Microsoft sign-in, the rclone drive — 4.16.1): ids
// in hoangducdt-dot's state folder, shown in Settings → About; a notification at start while some
// are left. Ids only in the file: the commands are built here (lib/nextsteps.js).
Singleton {
    id: root

    property string content: ""
    // found here too: quickshell built on another Qt (it may crash) — shown while that holds
    property var qt: null
    // and Quickshell itself not the 0.3 release the shell is written for (its version, else null)
    property var qsv: null
    // (quickshell-git: nothing rebuilds it by itself — its own words for the Qt step)
    property bool qsGit: false
    // (no rebuild service — installed without hoangducdt-dot: how to rebuild by hand, audit 5 R3#10)
    property bool qsManual: false
    readonly property var steps: N.parse(N.found(content, qt, qsGit, qsv, qsManual))
    property bool told: false
    onStepsChanged: if (!told && steps.length) { told = true; later.start(); }

    function done(id: string): void {
        content = N.without(content, id);
        file.setText(content);
    }
    // each step is found done by itself (lib/nextsteps.js checkArgv; the Qt one by qtMismatch):
    // at start, when Settings → About shows them, and every few seconds while Settings is open
    property var slowRan: ({})     // a slow check's last run (lib/nextsteps.js due)
    function refresh(): void {
        if (!qtCheck.running && N.qtRecheck(content, qt)) qtCheck.running = true;
        if (checks.running) return;
        const a = N.checkArgv(N.due(steps, slowRan, Date.now()));
        if (a) { checks.command = Proc.run(a); checks.running = true; }
    }
    Process {
        id: checks
        stdout: StdioCollector { onStreamFinished: N.doneIds(text).forEach(id => root.done(id)) }
    }
    Timer { interval: 8000; repeat: true; running: ShellState.settingsOpen && root.steps.length > 0; onTriggered: root.refresh() }

    FileView {
        id: file
        path: Paths.stateHome + "/hoangducdt-dot/next-steps"
        printErrors: false
        watchChanges: true
        onFileChanged: reload()
        onLoaded: { root.content = text(); root.refresh(); }
        onLoadFailed: root.content = ""
    }
    // (the installer may have noted it: dropped once the two match again)
    Process {
        id: qtCheck
        running: true
        command: ["sh", "-c", "b=$(readlink -f /usr/bin/quickshell) && tr -c '[:print:]' '\\n' < \"$b\" | grep -xE -m1 '6\\.[0-9]+\\.[0-9]+'; echo ---; pacman -Q qt6-base 2>&1; echo ---; qs --version 2>/dev/null | head -n1; echo ---; pacman -Qq quickshell-git 2>/dev/null; echo ---; systemctl cat hoangducdt-quickshell-rebuild.service >/dev/null 2>&1 && echo unit"]
        stdout: StdioCollector {
            onStreamFinished: {
                const [built, pkg, qs, git, unit] = text.split("---\n");
                root.qsGit = (git || "").trim() === "quickshell-git";
                root.qsManual = (unit || "").trim() !== "unit";
                root.qt = N.qtMismatch(built, pkg);
                root.qsv = N.qsUnsupported(qs);
                if (root.qsv) console.warn("Quickshell " + root.qsv + ": the shell is written for 0.3.2 (Settings → About)");
                if (!root.qt && root.content.split("\n").indexOf("quickshell-rebuild") >= 0) root.done("quickshell-rebuild");
            }
        }
    }
    Timer { id: later; interval: 6000; onTriggered: notify.running = true }
    Process {
        id: notify
        command: Proc.run(["notify-send", "-a", Proc.APP, "-i", "dialog-information", "-A", "open=" + I18n.tr("Cài đặt"),
                  I18n.tr("Còn việc cần làm sau khi cài"), root.steps.map(s => "• " + I18n.tr(s.title)).join("\n") + "\n" + I18n.tr("Xem Cài đặt → Giới thiệu → Việc còn lại sau khi cài.")])
        stdout: StdioCollector {
            onStreamFinished: if (text.trim() === "open") { ShellState.settingsPage = "Giới thiệu"; ShellState.settingsOpen = true; }
        }
    }
}
