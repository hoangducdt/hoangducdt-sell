import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/fprint.js" as F

// Fingerprints (5.87, services/Fingerprint.qml): the ten fingers as two hands; an enrolled finger is
// filled. Tap an empty finger to enrol it; tap an enrolled one to scan it again or delete it.
ColumnLayout {
    id: root

    property string picked: ""           // an enrolled finger whose actions are shown
    property bool confirmAll: false      // "delete all" asks once more
    readonly property var labels: ({
        "left-thumb": I18n.tr("Ngón cái trái"), "left-index-finger": I18n.tr("Ngón trỏ trái"), "left-middle-finger": I18n.tr("Ngón giữa trái"),
        "left-ring-finger": I18n.tr("Ngón áp út trái"), "left-little-finger": I18n.tr("Ngón út trái"),
        "right-thumb": I18n.tr("Ngón cái phải"), "right-index-finger": I18n.tr("Ngón trỏ phải"), "right-middle-finger": I18n.tr("Ngón giữa phải"),
        "right-ring-finger": I18n.tr("Ngón áp út phải"), "right-little-finger": I18n.tr("Ngón út phải")
    })
    // as the hands lie on a table: left little → thumb, right thumb → little
    readonly property var order: F.FINGERS.slice(0, 5).reverse().concat(F.FINGERS.slice(5))

    spacing: Theme.spacing.small
    Component.onCompleted: Fingerprint.refresh()
    // Settings closed mid-enrolment: stop it — the reader stayed claimed and fprintd-enroll ran on (audit 8 R5#F9)
    Component.onDestruction: if (Fingerprint.enrolling) Fingerprint.cancel()

    StyledText {
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        size: "small"
        color: Theme.colors.m3onSurfaceVariant
        text: Fingerprint.state === "missing" ? I18n.tr("Chưa cài fprintd — cài gói fprintd để dùng cảm biến vân tay")
            : Fingerprint.state === "nodevice" ? I18n.tr("Không thấy cảm biến vân tay")
            : Fingerprint.state === "error" ? I18n.tr("fprintd báo lỗi — kiểm tra dịch vụ fprintd (journalctl -u fprintd)")
            : Fingerprint.state === "ok" ? Fingerprint.device + " · " + Fingerprint.fingers.length + I18n.tr(" ngón đã lưu")
            : I18n.tr("Đang đọc…")
    }
    RowLayout {
        visible: Fingerprint.state === "ok"
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: root.order
            StyledRect {
                id: fg
                required property string modelData
                required property int index
                readonly property bool has: Fingerprint.fingers.indexOf(modelData) >= 0
                readonly property bool now: Fingerprint.enrolling === modelData
                Layout.leftMargin: index === 5 ? Theme.spacing.large : 0   // a gap between the hands
                implicitWidth: 64; implicitHeight: 72
                radius: Theme.rounding.normal
                color: now ? Theme.colors.m3primaryContainer : root.picked === modelData ? Theme.colors.m3secondaryContainer
                    : has ? Theme.tint(Theme.colors.m3surfaceContainerHighest) : "transparent"
                border.width: 1
                border.color: has ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3outline, 0.4)
                opacity: Fingerprint.busy && !now ? 0.6 : 1
                ColumnLayout {
                    anchors.fill: parent; anchors.margins: 4; spacing: 2
                    MaterialIcon { Layout.alignment: Qt.AlignHCenter; icon: "fingerprint"; fill: fg.has ? 1 : 0; font.pixelSize: 28; color: fg.has ? Theme.colors.m3primary : Theme.colors.m3outline }
                    StyledText {
                        Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.Wrap; maximumLineCount: 2; marquee: false
                        text: root.labels[fg.modelData]; size: "small"; color: Theme.colors.m3onSurfaceVariant
                    }
                }
                StateLayer {
                    anchors.fill: parent
                    disabled: Fingerprint.busy
                    onActivated: { if (fg.has) root.picked = root.picked === fg.modelData ? "" : fg.modelData; else { root.picked = ""; Fingerprint.enroll(fg.modelData); } }
                }
            }
        }
    }
    // enrolling now
    RowLayout {
        visible: Fingerprint.enrolling !== "" || Fingerprint.note !== ""
        Layout.fillWidth: true
        spacing: Theme.spacing.normal
        MaterialIcon { visible: Fingerprint.enrolling !== ""; icon: "touch_app"; color: Theme.colors.m3primary }
        StyledText {
            Layout.fillWidth: true; wrapMode: Text.Wrap
            text: (Fingerprint.enrolling ? root.labels[Fingerprint.enrolling] + " · " + I18n.tr("lần quét ") + Fingerprint.stages + " — " : "") + Fingerprint.note
            color: Fingerprint.noteIsError ? Theme.colors.m3error : Theme.colors.m3onSurface
        }
        Chip { visible: Fingerprint.enrolling !== ""; text: I18n.tr("Huỷ"); icon: "close"; onClicked: Fingerprint.cancel() }
    }
    // actions of the picked finger
    Flow {
        visible: root.picked !== "" && !Fingerprint.busy
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        StyledText { text: root.labels[root.picked] ?? ""; font.weight: Font.DemiBold }
        Chip { text: I18n.tr("Quét lại"); icon: "refresh"; onClicked: { const f = root.picked; root.picked = ""; Fingerprint.enroll(f); } }
        Chip { text: I18n.tr("Xoá"); icon: "delete"; onClicked: { const f = root.picked; root.picked = ""; Fingerprint.remove(f); } }
    }
    RowLayout {
        visible: Fingerprint.state === "ok" && Fingerprint.fingers.length > 0 && !Fingerprint.busy
        Chip {
            text: root.confirmAll ? I18n.tr("Bấm lần nữa để xoá hết") : I18n.tr("Xoá tất cả vân tay")
            icon: root.confirmAll ? "warning" : "delete_sweep"
            selected: root.confirmAll
            onClicked: { root.picked = ""; if (root.confirmAll) { root.confirmAll = false; Fingerprint.removeAll(); } else root.confirmAll = true; }
        }
        Chip { text: I18n.tr("Đọc lại"); icon: "sync"; onClicked: Fingerprint.refresh() }
    }
}
