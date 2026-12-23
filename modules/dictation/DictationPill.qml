import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components

PanelWindow {
    ScaleRepaint {}
    id: win

    readonly property bool listening: Dictation.listening
    readonly property bool busy: Dictation.phase !== "idle"
    property string pinnedOutput: ""
    Component.onCompleted: pinnedOutput = Niri.focusedOutput ?? ""
    screen: Quickshell.screens.find(s => s.name === pinnedOutput) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-dictation"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: listening ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { bottom: true }
    margins.bottom: Theme.insetsFor(screen ? screen.name : "").bottom + 80
    implicitWidth: pill.implicitWidth
    implicitHeight: pill.implicitHeight
    mask: Region { item: pill }

    Shortcut { sequence: "Escape"; enabled: win.listening; onActivated: Dictation.stop() }

    StyledRect {
        id: pill
        implicitWidth: row.implicitWidth + Theme.padding.large * 2
        implicitHeight: 52
        radius: height / 2
        color: Theme.colors.m3surfaceContainerHigh
        border.width: 1
        border.color: win.listening ? Theme.colors.m3primary : Theme.colors.m3outlineVariant

        RowLayout {
            id: row
            anchors.centerIn: parent
            spacing: Theme.spacing.normal

            MaterialIcon {
                icon: win.listening ? "mic" : win.busy ? "hourglass_top" : Dictation.needsSetup ? "settings_voice" : "content_paste"
                fill: 1
                color: Theme.colors.m3primary
            }
            Row {
                visible: win.listening
                Layout.preferredHeight: 28
                Layout.alignment: Qt.AlignVCenter
                spacing: 2
                Repeater {
                    model: 24
                    Rectangle {
                        required property int index
                        readonly property real v: Voice.levels[Voice.levels.length - 24 + index] ?? 0
                        width: 3; radius: 1.5
                        height: Math.max(3, v * 26)
                        anchors.verticalCenter: parent.verticalCenter
                        color: Theme.colors.m3primary
                        opacity: 0.35 + 0.65 * (index / 23)
                    }
                }
            }
            StyledText {
                Layout.maximumWidth: 460
                elide: Text.ElideRight
                text: win.listening ? I18n.tr("Đang nghe… Esc để dừng") : win.busy ? I18n.tr("Đang chuyển giọng nói thành chữ…") : Dictation.message
            }
            Chip {
                visible: !win.busy && Dictation.needsSetup
                text: I18n.tr("Mở Cài đặt")
                icon: "settings"
                onClicked: Dictation.openSettings()
            }
            IconButton {
                visible: win.listening
                icon: "stop_circle"; padding: 4
                tooltip: I18n.tr("Dừng và lấy chữ")
                onClicked: Dictation.stop()
            }
            IconButton {
                icon: "close"; padding: 4
                tooltip: win.busy ? I18n.tr("Huỷ, bỏ đoạn vừa nói") : I18n.tr("Đóng")
                onClicked: win.busy ? Dictation.cancel() : Dictation.dismiss()
            }
        }
    }
}
