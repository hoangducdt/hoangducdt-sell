import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// Power timer (services/PowerTimer.qml): pick what happens (tiles), then when (chips or minutes).
// While one is set: its countdown and Cancel.
ColumnLayout {
    id: root
    spacing: Theme.spacing.large

    property string action: "poweroff"
    function start(minutes: real): void { PowerTimer.set(root.action, minutes); }

    // ── set: the countdown ──
    CircularProgress {
        visible: PowerTimer.active
        Layout.alignment: Qt.AlignHCenter
        implicitWidth: 220
        implicitHeight: 220
        thickness: 12
        color: PowerTimer.plan?.action === "lock" ? Theme.colors.m3primary : Theme.colors.m3error
        value: PowerTimer.plan ? PowerTimer.remaining / PowerTimer.plan.total : 0
        icon: PowerTimer.current?.icon ?? "schedule"
        label: Countdown.fmt(PowerTimer.remaining)
        sublabel: PowerTimer.plan ? PowerTimer.labelOf(PowerTimer.plan.action) + (PowerTimer.paused ? " · " + I18n.tr("Tạm dừng") : "") : ""
    }
    RowLayout {
        visible: PowerTimer.active
        Layout.alignment: Qt.AlignHCenter
        spacing: Theme.spacing.small
        IconButton { icon: PowerTimer.paused ? "play_arrow" : "pause"; tooltip: PowerTimer.paused ? I18n.tr("Tiếp tục") : I18n.tr("Tạm dừng"); type: "filled"; padding: 10; onClicked: PowerTimer.paused ? PowerTimer.resume() : PowerTimer.pause() }
        IconButton { icon: "stop"; tooltip: I18n.tr("Huỷ hẹn giờ"); type: "tonal"; padding: 10; onClicked: PowerTimer.cancel() }
    }

    // ── not set: what, then when ──
    GridLayout {
        visible: !PowerTimer.active
        Layout.alignment: Qt.AlignHCenter
        columns: 2
        columnSpacing: Theme.spacing.small
        rowSpacing: Theme.spacing.small
        Repeater {
            model: PowerTimer.actions
            StyledRect {
                id: tile
                required property var modelData
                readonly property bool chosen: root.action === modelData.id
                implicitWidth: 150
                implicitHeight: 76
                radius: Theme.rounding.large
                color: chosen ? Theme.colors.m3primaryContainer : Theme.tint(Theme.colors.m3surfaceContainerHighest)
                border.width: chosen ? 2 : 0
                border.color: Theme.colors.m3primary
                ColumnLayout {
                    anchors.centerIn: parent
                    spacing: 4
                    MaterialIcon {
                        Layout.alignment: Qt.AlignHCenter
                        icon: tile.modelData.icon
                        fill: tile.chosen ? 1 : 0
                        font.pixelSize: Theme.fontSize.extraLarge
                        color: tile.chosen ? Theme.colors.m3onPrimaryContainer : Theme.colors.m3onSurfaceVariant
                    }
                    StyledText {
                        Layout.alignment: Qt.AlignHCenter
                        text: I18n.tr(tile.modelData.label)
                        font.weight: tile.chosen ? Font.DemiBold : Font.Normal
                        color: tile.chosen ? Theme.colors.m3onPrimaryContainer : Theme.colors.m3onSurface
                    }
                }
                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: { Sounds.play("click"); root.action = tile.modelData.id; }
                }
            }
        }
    }
    StyledText {
        visible: !PowerTimer.active
        Layout.alignment: Qt.AlignHCenter
        text: I18n.tr("Sau bao lâu?")
        color: Theme.colors.m3onSurfaceVariant
    }
    GridLayout {
        visible: !PowerTimer.active
        Layout.alignment: Qt.AlignHCenter
        columns: 3
        columnSpacing: Theme.spacing.small
        rowSpacing: Theme.spacing.small
        Repeater {
            model: PowerTimer.presets
            Chip { required property int modelData; text: modelData + I18n.tr(" phút"); onClicked: root.start(modelData) }
        }
    }
    RowLayout {
        visible: !PowerTimer.active
        Layout.alignment: Qt.AlignHCenter
        StyledRect {
            implicitWidth: 90; implicitHeight: 38; radius: Theme.rounding.full
            color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
            TextInput {
                id: custom
                anchors.fill: parent
                anchors.leftMargin: 14
                verticalAlignment: TextInput.AlignVCenter
                validator: IntValidator { bottom: 1; top: 1440 }
                color: Theme.colors.m3onSurface
                font.family: Theme.fontFamily
                font.pixelSize: Theme.fontSize.normal
                onAccepted: if (parseInt(text) > 0) root.start(parseInt(text))
            }
        }
        StyledText { text: I18n.tr("phút"); color: Theme.colors.m3onSurfaceVariant }
        Chip { text: I18n.tr("Hẹn"); selected: true; onClicked: if (parseInt(custom.text) > 0) root.start(parseInt(custom.text)) }
    }
    ClockInput {
        visible: !PowerTimer.active
        onPicked: minutes => root.start(minutes)
    }
}
