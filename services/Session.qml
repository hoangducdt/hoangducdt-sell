pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/session.js" as S

Singleton {
    id: root

    readonly property var actions: [
        { id: "lock", label: I18n.tr("Khoá"), icon: "lock", cmd: [] },
        { id: "poweroff", label: I18n.tr("Tắt máy"), icon: "power_settings_new", cmd: ["systemctl", "poweroff"] },
        { id: "reboot", label: I18n.tr("Khởi động lại"), icon: "restart_alt", cmd: ["systemctl", "reboot"] },
        { id: "suspend", label: I18n.tr("Ngủ"), icon: "bedtime", cmd: ["systemctl", "suspend"] },
        { id: "logout", label: I18n.tr("Đăng xuất"), icon: "logout", cmd: ["niri", "msg", "action", "quit", "--skip-confirmation"] }
    ]
    // 6.13: hibernate, hybrid sleep, reboot into the firmware (UEFI) or a boot loader entry — only
    // what logind allows on this machine (read with refreshExtra(), when the power menu opens)
    property var caps: ({})
    readonly property var extra: S.extraActions(caps).map(a => Object.assign({}, a, ({
        hibernate: { label: I18n.tr("Ngủ đông"), icon: "ac_unit" },
        hybrid: { label: I18n.tr("Ngủ lai"), icon: "mode_night" },
        firmware: { label: I18n.tr("Vào UEFI"), icon: "memory" }
    })[a.id] ?? { label: a.name, icon: "restart_alt" }))
    function refreshExtra(): void { if (!capsProc.running) capsProc.running = true; }
    Process {
        id: capsProc
        command: ["sh", "-c", S.CAPS_SH]
        stdout: StdioCollector { onStreamFinished: root.caps = S.parseCaps(text) }
    }

    function run(id: string): void {
        if (id === "lock") { ShellState.lock(); return; }   // our own lock screen (modules/lock)
        const a = actions.find(x => x.id === id) ?? extra.find(x => x.id === id);
        if (!a) return;
        // 6.32: the open windows saved first (winSession.autoSave), the action run once written
        if (WinSession.autoSave && ["poweroff", "reboot", "logout"].indexOf(a.id) >= 0) WinSession.saveThen(a.cmd);
        else Quickshell.execDetached(a.cmd);
    }
}
