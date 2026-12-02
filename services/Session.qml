pragma Singleton
import QtQuick
import Quickshell

Singleton {
    readonly property var actions: [
        { id: "lock", label: I18n.tr("Khoá"), icon: "lock", cmd: [] },
        { id: "poweroff", label: I18n.tr("Tắt máy"), icon: "power_settings_new", cmd: ["systemctl", "poweroff"] },
        { id: "reboot", label: I18n.tr("Khởi động lại"), icon: "restart_alt", cmd: ["systemctl", "reboot"] },
        { id: "suspend", label: I18n.tr("Ngủ"), icon: "bedtime", cmd: ["systemctl", "suspend"] },
        { id: "logout", label: I18n.tr("Đăng xuất"), icon: "logout", cmd: ["niri", "msg", "action", "quit", "--skip-confirmation"] }
    ]

    function run(id: string): void {
        if (id === "lock") { ShellState.lock(); return; }   // our own lock screen (modules/lock)
        const a = actions.find(x => x.id === id);
        if (a) Quickshell.execDetached(a.cmd);
    }
}
