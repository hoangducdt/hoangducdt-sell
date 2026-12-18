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
    readonly property bool shown: OneDriveSell.running
    readonly property var c: S.tray(OneDriveSell.model)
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
        text: I18n.tr(root.c.label)
        rows: root.c.rows.map(r => ({ label: r.file ? r.label : I18n.tr(r.label), value: r.failed ? I18n.tr(r.value) : r.value, progress: r.progress, level: r.level }))
        hint: I18n.tr("Bấm: mở cài đặt OneDrive")
        readonly property bool signedIn: OneDriveSell.model.state !== "need-login"
        // (pause for 2 / 8 / 24 hours, as OneDrive's own)
        actions: !signedIn ? [{ icon: "login", label: I18n.tr("Đăng nhập") }]
                 : OneDriveSell.model.paused
                   ? [{ icon: "folder_open", label: I18n.tr("Mở thư mục") },
                      { icon: "play_arrow", label: OneDriveSell.model.pausedUntil
                            ? I18n.tr("Tiếp tục (tự tiếp tục lúc %1)").arg(OneDriveSell.pausedUntilText()) : I18n.tr("Tiếp tục") }]
                   : [{ icon: "folder_open", label: I18n.tr("Mở thư mục") },
                      // (something failed: try again now, rather than a plain sync)
                      (OneDriveSell.model.failed || []).length ? { icon: "replay", label: I18n.tr("Thử lại ngay") } : { icon: "sync", label: I18n.tr("Đồng bộ ngay") }]
                     .concat(S.PAUSE_HOURS.map(h => ({ icon: "pause", label: I18n.tr("Tạm dừng %1 giờ").arg(h) })))
        onTriggered: i => {
            if (!signedIn) { OneDriveSell.login(); root.openSettings(); return; }
            if (i === 0) OneDriveSell.openMount();
            else if (OneDriveSell.model.paused) OneDriveSell.resume();
            else if (i === 1) { if ((OneDriveSell.model.failed || []).length) OneDriveSell.retry(); else OneDriveSell.syncNow(); }
            else OneDriveSell.pauseFor(S.PAUSE_HOURS[i - 2]);
        }
    }
}
