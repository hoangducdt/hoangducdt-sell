pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/software.js" as S
import "../lib/maintenance.js" as Mt
import "../lib/launcher.js" as L
import "../lib/proc.js" as Proc

// 6.33: installed software (lib/software.js), read when Settings → Hệ thống → Phần mềm opens (refresh):
// nothing in the background. One job at a time — a Flatpak update or removal — runs here with its output
// shown live (log); a pacman package is removed in a terminal (sudo asks there).
Singleton {
    id: root

    property var data: ({ pacman: [], flatpak: [], flatpakAvailable: false, updates: [] })
    readonly property bool loading: lister.running
    // the job: { title, running, code } and its last lines
    property var job: null
    property var log: []
    readonly property bool busy: runner.running || remover.running

    function refresh(): void { if (!lister.running) lister.running = true; }
    function _start(title: string, argv: var): void {
        if (runner.running) return;
        log = [];
        job = { title: title, running: true, code: -1 };
        runner.command = Proc.guarded(argv);
        runner.running = true;
    }
    function updateFlatpaks(): void { root._start(I18n.tr("Cập nhật Flatpak"), S.flatpakUpdateArgv()); }
    function removeFlatpak(app: var): void {
        root._start(I18n.tr("Gỡ %1").arg(app.name), S.flatpakRemoveArgv(app.id, app.installation));
    }
    function cancel(): void { if (runner.running) runner.running = false; }
    function removePackage(name: string): void {
        if (remover.running || !S.validPkg(name)) return;
        remover.command = Mt.inTerminal(Config.terminal(), I18n.tr("Xong — Enter để đóng cửa sổ này."), S.pacmanRemoveArgv(name), L.terminalArgv);
        remover.running = true;
    }

    Process {
        id: lister
        command: ["sh", "-c", S.LIST_SH]
        stdout: StdioCollector { onStreamFinished: root.data = S.parse(text) }
    }
    Process {
        id: runner
        stdout: SplitParser { onRead: line => root.log = S.logAppend(root.log, line, 300) }
        stderr: SplitParser { onRead: line => root.log = S.logAppend(root.log, line, 300) }
        onExited: code => { root.job = Object.assign({}, root.job, { running: false, code: code }); root.refresh(); }
    }
    // the terminal removing a pacman package: when it closes, read the list again
    Process {
        id: remover
        onExited: root.refresh()
    }
}
