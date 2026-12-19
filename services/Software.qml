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
    // 5.96.1: repo packages installed by installPackages (a feature's Install button), once pacman ends well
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
    // 6.39: a row of the launcher's package search (lib/pkgsearch.js install): a repo package through
    // pkexec (after pacman's lock) or a Flatpak app here with the log; an AUR one in a terminal with the
    // helper (PKGBUILD shown there). false: nothing started (busy, no AUR helper, a bad row).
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
    // 5.96.1: the repo packages a feature needs (Settings' Install buttons, components/InstallChip.qml) —
    // like a launcher row: pkexec pacman after pacman's lock, the log in Settings → Phần mềm. false: nothing
    // started (busy, a bad name)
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
    // the terminal removing a pacman package (or installing an AUR one): when it closes, read the list again
    Process {
        id: remover
        onExited: root.refresh()
    }
}
