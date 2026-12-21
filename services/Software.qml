pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/software.js" as S
import "../lib/updates.js" as U
import "../lib/pkgsearch.js" as PS
import "../lib/maintenance.js" as Mt
import "../lib/launcher.js" as L
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property var data: ({ pacman: [], flatpak: [], flatpakAvailable: false, updates: [] })
    readonly property bool loading: lister.running
    property var job: null
    property var _steps: []
    property var log: []
    readonly property bool busy: runner.running || remover.running
    signal packagesInstalled(var names)

    function refresh(): void { if (!lister.running) lister.running = true; }
    function _start(title: string, argv: var): void {
        if (runner.running) return;
        log = [];
        _steps = [];
        job = { title: title, running: true, code: -1, cancellable: true, outcome: "", aurInTerminal: false };
        runner.command = Proc.guarded(argv);
        runner.running = true;
    }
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
    function upgradeInTerminal(): void { Updates.upgrade(I18n.tr("Xong — Enter để đóng cửa sổ này.")); }
    function updateFlatpaks(): void { root._start(I18n.tr("Cập nhật Flatpak"), S.flatpakUpdateArgv()); }
    function removeFlatpak(app: var): void {
        root._start(I18n.tr("Gỡ %1").arg(app.name), S.flatpakRemoveArgv(app.id, app.installation));
    }
    function install(row: var): bool {
        const plan = PS.install(row, Updates.result.helper);
        if (!plan) return false;
        if (plan.terminal) {
            if (remover.running) return false;
            remover.command = Mt.inTerminal(Config.terminal(), I18n.tr("Xong — Enter để đóng cửa sổ này."), plan.terminal, L.terminalArgv);
            remover.running = true;
            return true;
        }
        if (runner.running) return false;
        _steps = [];
        log = S.logAppend([], "» " + plan.inShell.join(" "), 300);
        job = { title: I18n.tr("Cài %1").arg(row.name), running: true, code: -1, cancellable: row.src === "flatpak", outcome: "", aurInTerminal: false };
        runner.command = Proc.guarded(row.src === "pacman" ? U.waitLock(plan.inShell, I18n.tr("Đang chờ pacman khác chạy xong…")) : plan.inShell);
        runner.running = true;
        return true;
    }
    function installPackages(names: var): bool {
        const argv = PS.repoInstall(names);
        if (!argv || runner.running) return false;
        _steps = [];
        log = S.logAppend([], "» " + argv.join(" "), 300);
        job = { title: I18n.tr("Cài %1").arg(names.join(", ")), running: true, code: -1, cancellable: false, outcome: "", aurInTerminal: false, packages: names.slice() };
        runner.command = Proc.guarded(U.waitLock(argv, I18n.tr("Đang chờ pacman khác chạy xong…")));
        runner.running = true;
        return true;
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
            if (code === 0 && root.job.packages) root.packagesInstalled(root.job.packages);
            if (upgrade) { Updates.lastCheck = 0; Updates.check(false); }
        }
    }
    Process {
        id: remover
        onExited: root.refresh()
    }
}
