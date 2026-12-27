pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/session.js" as S
import "../lib/switchuser.js" as U

Singleton {
    id: root

    readonly property var actions: [
        { id: "lock", label: I18n.tr("Khoá"), icon: "lock", cmd: [] },
        { id: "poweroff", label: I18n.tr("Tắt máy"), icon: "power_settings_new", cmd: ["systemctl", "poweroff"] },
        { id: "reboot", label: I18n.tr("Khởi động lại"), icon: "restart_alt", cmd: ["systemctl", "reboot"] },
        { id: "suspend", label: I18n.tr("Ngủ"), icon: "bedtime", cmd: ["systemctl", "suspend"] },
        { id: "logout", label: I18n.tr("Đăng xuất"), icon: "logout", cmd: ["niri", "msg", "action", "quit", "--skip-confirmation"] }
    ].concat(U.greeterArgv(sw).length ? [{ id: "switch", label: I18n.tr("Chuyển người dùng"), icon: "switch_account", cmd: [] }] : [])
    property var caps: ({})
    property bool capsRead: false
    readonly property var extra: S.extraActions(caps).map(a => Object.assign({}, a, ({
        hibernate: { label: I18n.tr("Ngủ đông"), icon: "ac_unit" },
        hybrid: { label: I18n.tr("Ngủ lai"), icon: "mode_night" },
        firmware: { label: I18n.tr("Vào UEFI"), icon: "memory" }
    })[a.id] ?? { label: a.name, icon: "restart_alt" })).concat(sw.sessions.map(x => ({ id: "user:" + x.id, label: I18n.tr("Phiên của %1").arg(x.user), icon: "account_circle", cmd: [] })))
    function refreshExtra(): void {
        if (!capsProc.running) capsProc.running = true;
        if (!swProc.running) swProc.running = true;
    }
    property var sw: ({ method: "none", seatPath: "", sessions: [] })
    Process {
        id: swProc
        running: true
        command: ["sh", "-c", U.DETECT_SH]
        stdout: StdioCollector { onStreamFinished: root.sw = U.parse(text) }
    }
    property var pendingSwitch: []
    function switchUser(): string {
        const argv = U.greeterArgv(sw);
        if (!argv.length) return "no display manager to switch through";
        lockThen(argv);
        return "ok";
    }
    function switchTo(id: string): void {
        const argv = U.activateArgv(id);
        if (argv.length) lockThen(argv);
    }
    function lockThen(argv: var): void {
        pendingSwitch = argv;
        ShellState.lock();
        switchTries = 0;
        switchGiveUp.restart();
        trySwitch();
    }
    property int switchTries: 0
    function trySwitch(): void {
        if (!pendingSwitch.length || !ShellState.lockSecure || switchProc.running) return;
        switchProc.command = pendingSwitch;
        switchProc.running = true;
    }
    Process {
        id: switchProc
        onExited: code => {
            if (code === 0 || ++root.switchTries >= 10) root.pendingSwitch = [];
            else switchAgain.restart();
        }
    }
    Timer { id: switchAgain; interval: 200; onTriggered: root.trySwitch() }
    Timer { id: switchGiveUp; interval: 5000; onTriggered: root.pendingSwitch = [] }
    Connections {
        target: ShellState
        function onLockSecureChanged() { root.trySwitch(); }
    }
    Process {
        id: capsProc
        command: ["sh", "-c", S.CAPS_SH]
        stdout: StdioCollector { onStreamFinished: { root.caps = S.parseCaps(text); root.capsRead = true; } }
    }

    function run(id: string): void {
        if (id === "lock") { ShellState.lock(); return; }
        if (id === "switch") { switchUser(); return; }
        if (id.indexOf("user:") === 0) { switchTo(id.slice(5)); return; }
        const a = actions.find(x => x.id === id) ?? extra.find(x => x.id === id);
        if (!a) return;
        if (WinSession.autoSave && ["poweroff", "reboot", "logout"].indexOf(a.id) >= 0) WinSession.saveThen(a.cmd);
        else Quickshell.execDetached(a.cmd);
    }
}
