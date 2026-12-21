import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../lib/onedrivesell.js" as S

// 6.159.8.2 / 6.160.5: a cloud drive (OneDrive, Google Drive) in the tray (services/CloudDrive.qml) — there while it runs: the icon says the
// state (red when it needs the user), a count while files move; the hover info: the state, the drive's
// space, each transfer with its progress, and actions. Click: Settings → the drive.
Item {
    id: root
    required property CloudDrive drive
    required property real size
    // (also turned on but not starting: red, Settings says why — audit 6.159.10 UX-3)
    readonly property bool shown: drive.running || (drive.notRunning !== null && drive.startError !== null)
    readonly property var c: S.tray(Object.assign({}, drive.model, { autoPaused: drive.autoPaused,
                                                                          startError: drive.running ? null : drive.startError }), drive.account)
    readonly property string icon: c.icon
    visible: shown
    implicitWidth: size
    implicitHeight: size

    function openSettings(): void { ShellState.settingsPage = "Ngày giờ & khởi động › " + drive.name; ShellState.settingsOpen = true; }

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
        title: drive.model.owner ? drive.name + " · " + drive.model.owner : drive.name
        // (the time it takes up again said here, not in the button: it was cut there — audit 6.159.10 UX-10)
        text: drive.tr(root.c.label) + (drive.model.paused && drive.model.pausedUntil
                                       ? " · " + I18n.tr("tự tiếp tục lúc %1").arg(drive.pausedUntilText()) : "")
        rows: root.c.rows.map(r => ({ label: r.file ? r.label : I18n.tr(r.label), value: r.failed ? I18n.tr(r.value) : r.value, progress: r.progress, level: r.level, list: r.file }))
        listSlots: root.c.slots || 0
        hint: drive.tr("Bấm: mở cài đặt OneDrive")
        // what the card offers (S.trayActions), each with what it does: a held mass deletion answered right
        // here (Delete / Keep, as OneDrive's own), pause for 2 / 8 / 24 hours…; not connected: Settings only
        readonly property var acts: S.trayActions(drive.running, drive.model).map(a => Object.assign({}, a, {
            label: a.brand ? drive.tr(a.label) : a.hours ? I18n.tr(a.label).arg(a.hours) : I18n.tr(a.label)
        }))
        actions: acts
        onTriggered: i => {
            const a = acts[i];
            if (!a) return;
            switch (a.id) {
            case "settings": root.openSettings(); break;
            case "login": drive.login(); root.openSettings(); break;
            case "confirmDeletes": drive.confirmDeletes(0); break;
            case "keepDeletes": drive.keepDeletes(); break;
            case "open": drive.openMount(); break;
            case "resume": drive.resume(); break;
            case "retry": drive.retry(); break;
            case "sync": drive.syncNow(); break;
            default: if (a.hours) drive.pauseFor(a.hours);
            }
        }
    }
}
