import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../lib/onedrivesell.js" as S

// 6.159.8.2: OneDrive in the tray (services/OneDriveSell.qml) — there while it runs: the icon says the
// state (red when it needs the user), a count while files move; the hover info: the state, the drive's
// space, each transfer with its progress, and actions. Click: Settings → OneDrive.
Item {
    id: root
    required property real size
    // (also turned on but not starting: red, Settings says why — audit 6.159.10 UX-3)
    readonly property bool shown: OneDriveSell.running || (OneDriveSell.notRunning !== null && OneDriveSell.startError !== null)
    readonly property var c: S.tray(Object.assign({}, OneDriveSell.model, { autoPaused: OneDriveSell.autoPaused,
                                                                          startError: OneDriveSell.running ? null : OneDriveSell.startError }))
    readonly property string icon: c.icon
    visible: shown
    implicitWidth: size
    implicitHeight: size

    function openSettings(): void { ShellState.settingsPage = "Ngày giờ & khởi động › OneDrive"; ShellState.settingsOpen = true; }

    MaterialIcon {
        anchors.centerIn: parent
        icon: root.c.icon
        font.pixelSize: root.size - 2
        color: root.c.error ? Theme.colors.m3error : Theme.colors.m3onSurface
    }
    Rectangle { // the count (files moving, operations waiting)
        visible: root.c.text !== ""
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        anchors.margins: -2
        width: Math.max(height, badge.implicitWidth + 4)
        height: badge.implicitHeight
        radius: height / 2
        color: root.c.error ? Theme.colors.m3error : Theme.colors.m3primary
        StyledText {
            id: badge
            anchors.centerIn: parent
            text: root.c.text.length > 3 ? "999+" : root.c.text
            font.pixelSize: Math.max(8, root.size * 0.42)
            color: root.c.error ? Theme.colors.m3onError : Theme.colors.m3onPrimary
        }
    }
    MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: root.openSettings()
    }
    BarInfo {
        target: root
        hovered: area.containsMouse
        title: OneDriveSell.model.owner ? "OneDrive · " + OneDriveSell.model.owner : "OneDrive"
        // (the time it takes up again said here, not in the button: it was cut there — audit 6.159.10 UX-10)
        text: I18n.tr(root.c.label) + (OneDriveSell.model.paused && OneDriveSell.model.pausedUntil
                                       ? " · " + I18n.tr("tự tiếp tục lúc %1").arg(OneDriveSell.pausedUntilText()) : "")
        rows: root.c.rows.map(r => ({ label: r.file ? r.label : I18n.tr(r.label), value: r.failed ? I18n.tr(r.value) : r.value, progress: r.progress, level: r.level, list: r.file }))
        listSlots: root.c.slots || 0
        hint: I18n.tr("Bấm: mở cài đặt OneDrive")
        readonly property bool signedIn: OneDriveSell.model.state !== "need-login"
        // what the card offers, each with what it does: a held mass deletion answered right here
        // (Delete / Keep, as OneDrive's own), pause for 2 / 8 / 24 hours…
        readonly property var acts: {
            if (!signedIn) return [{ id: "login", icon: "login", label: I18n.tr("Đăng nhập") }];
            let a = [];
            if (OneDriveSell.model.deletesHeld > 0)
                a.push({ id: "confirmDeletes", icon: "delete_forever", label: I18n.tr("Xoá trên OneDrive") },
                       { id: "keepDeletes", icon: "restore", label: I18n.tr("Giữ lại") });
            a.push({ id: "open", icon: "folder_open", label: I18n.tr("Mở thư mục") });
            if (OneDriveSell.model.paused)
                a.push({ id: "resume", icon: "play_arrow", label: I18n.tr("Tiếp tục") });
            else {
                a.push((OneDriveSell.model.failed || []).length ? { id: "retry", icon: "replay", label: I18n.tr("Thử lại ngay") }
                                                                : { id: "sync", icon: "sync", label: I18n.tr("Đồng bộ ngay") });
                for (const h of S.PAUSE_HOURS) a.push({ id: "pause" + h, hours: h, icon: "pause", label: I18n.tr("Tạm dừng %1 giờ").arg(h) });
            }
            return a;
        }
        actions: acts
        onTriggered: i => {
            const a = acts[i];
            if (!a) return;
            switch (a.id) {
            case "login": OneDriveSell.login(); root.openSettings(); break;
            case "confirmDeletes": OneDriveSell.confirmDeletes(0); break;
            case "keepDeletes": OneDriveSell.keepDeletes(); break;
            case "open": OneDriveSell.openMount(); break;
            case "resume": OneDriveSell.resume(); break;
            case "retry": OneDriveSell.retry(); break;
            case "sync": OneDriveSell.syncNow(); break;
            default: if (a.hours) OneDriveSell.pauseFor(a.hours);
            }
        }
    }
}
