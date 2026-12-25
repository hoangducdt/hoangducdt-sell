pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import "../lib/dockersetup.js" as S
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property var st: S.parse("")
    property int users: 0
    property var pending: null
    property string error: ""
    readonly property bool busy: runner.running || st.work !== null
    readonly property string folder: st.dir || "/var/lib/docker"

    signal settled

    function acquire(): void { users++; reader.rerun(); }
    function release(): void { users = Math.max(0, users - 1); }
    function service(action: string): void { _run(S.serviceArgv(action)); }
    function pick(path: string): void {
        const p = S.cleanPath(path, Paths.home);
        error = ""; pending = null;
        if (!p || p === folder) { settled(); return; }
        checker.running = false;
        checker.command = Proc.run(S.checkArgv(p)); checker.running = true;
    }
    function drop(): void { pending = null; error = ""; settled(); }
    function apply(): void { if (pending) _helper(pending.action, pending.dir); }
    function reset(): void { _helper("reset", ""); }
    function clean(): void { _helper("clean", ""); }
    function _helper(action: string, dir: string): void {
        if (busy) return;
        if (!st.helper) { error = I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh"); return; }
        pending = null;
        _run(S.argv(action, dir));
    }
    function _run(argv: var): void {
        if (!argv || busy) return;
        error = "";
        runner.command = argv;
        runner.running = true;
    }

    Component.onCompleted: reader.rerun()
    Timer { interval: root.busy ? 1000 : 10000; repeat: true; running: root.users > 0; onTriggered: reader.rerun() }
    RerunProcess {
        id: reader
        command: Proc.run(S.readArgv())
        stdout: StdioCollector { onStreamFinished: root.st = S.parse(text) }
    }
    Process {
        id: checker
        stdout: StdioCollector {
            onStreamFinished: {
                const p = S.plan(text, root.st.dir);
                if (p.error) root.error = I18n.tr(S.ERRORS[p.error]);
                else root.pending = p;
            }
        }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: runErr }
        onExited: code => {
            const c = runner.command;
            if (code !== 0 && code !== 126) {
                const why = I18n.tr(S.errorText(runErr.text)) || I18n.tr("Lỗi %1").arg(code);
                root.error = c[0] !== "systemctl" ? why : root.st.gone ? I18n.tr(S.ERRORS.missing) + ": " + root.st.dir : I18n.tr("Không đổi được trạng thái Docker") + ": " + why;
            }
            else if (code === 0 && c[1] === S.HELPER && c[2] !== "clean") DotOptions.set(["DOCKER_DIR=" + (c[3] || "")]);
            reader.rerun();
            Docker.refresh();
            root.settled();
        }
    }
}
