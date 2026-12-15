pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/software.js" as S
import "../lib/updates.js" as U
import "../lib/maintenance.js" as Mt
import "../lib/launcher.js" as L
import "../lib/proc.js" as Proc

// 6.33: installed software (lib/software.js), read when Settings → Hệ thống → Phần mềm opens (refresh):
// nothing in the background. One job at a time — a Flatpak update or removal — runs here with its output
// shown live (log); a pacman package is removed in a terminal (sudo asks there). 6.33.1: the system upgrade
// (pacman through pkexec, then the AUR helper when updates.aurInShell is on) runs here too, step by step.
Singleton {
    id: root

    property var data: ({ pacman: [], flatpak: [], flatpakAvailable: false, updates: [] })
    readonly property bool loading: lister.running
    // the job: { title, running, code, cancellable, outcome, aurInTerminal } and its last lines
    property var job: null
    // the steps of the system upgrade still to run after the current one
    property var _steps: []
    property var log: []
    readonly property bool busy: runner.running || remover.running

    function refresh(): void { if (!lister.running) lister.running = true; }
    function _start(title: string, argv: var): void {
        if (runner.running) return;
        log = [];
        _steps = [];
        job = { title: title, running: true, code: -1, cancellable: true, outcome: "", aurInTerminal: false };
        runner.command = Proc.guarded(argv);
        runner.running = true;
    }
    // 6.33.1: pacman -Syu (pkexec), then the AUR step; each waits for pacman's lock. Not cancellable: a
    // transaction stopped half way breaks the system (and pkexec's pacman is root's, out of reach anyway).
    function upgradeSystem(): void {
        if (runner.running) return;
        const r = Updates.result;
        const plan = U.shellUpgradeSteps(r.helper, r.review, (r.aur ?? []).length > 0, Config.get("updates.aurInShell", false));
        log = [];
        job = { title: I18n.tr("Cập nhật hệ thống"), running: true, code: -1, cancellable: false, outcome: "", aurInTerminal: plan.aurInTerminal };
        _steps = plan.steps;
        _next();
    }
    function _next(): void {
        const step = _steps[0];
        _steps = _steps.slice(1);
        log = S.logAppend(log, "» " + step.argv.join(" "), 300);
        runner.command = Proc.guarded(U.waitLock(step.argv, I18n.tr("Đang chờ pacman khác chạy xong…")));
        runner.running = true;
    }
    // the AUR part left to a terminal (PKGBUILDs to review), or pacman needing an answer: the whole upgrade there
    function upgradeInTerminal(): void { Updates.upgrade(I18n.tr("Xong — Enter để đóng cửa sổ này.")); }
    function updateFlatpaks(): void { root._start(I18n.tr("Cập nhật Flatpak"), S.flatpakUpdateArgv()); }
    function removeFlatpak(app: var): void {
        root._start(I18n.tr("Gỡ %1").arg(app.name), S.flatpakRemoveArgv(app.id, app.installation));
    }
    function cancel(): void { if (runner.running && job?.cancellable) runner.running = false; }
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
        onExited: code => {
            if (code === 0 && root._steps.length) { root._next(); return; }
            root._steps = [];
            const upgrade = root.job?.cancellable === false;
            root.job = Object.assign({}, root.job, { running: false, code: code, outcome: U.stepOutcome(code) });
            root.refresh();
            if (upgrade) { Updates.lastCheck = 0; Updates.check(false); }
        }
    }
    // the terminal removing a pacman package: when it closes, read the list again
    Process {
        id: remover
        onExited: root.refresh()
    }
}
