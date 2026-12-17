import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.components

// One keyboard shortcut: its keys as caps, what it does, and an optional note.
StyledRect {
    id: kr
    property string keys: ""
    property string text: ""
    property string note: ""          // e.g. why a shell shortcut is off
    default property alias actions: rl.data   // 6.53: buttons at the end of the row (edit)
    Layout.fillWidth: true
    implicitHeight: Math.max(42, rl.implicitHeight + 12)
    radius: Theme.rounding.small
    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
    RowLayout {
        id: rl
        anchors.fill: parent
        anchors.leftMargin: Theme.padding.large
        anchors.rightMargin: Theme.padding.large
        spacing: Theme.spacing.normal
        Flow {
            Layout.preferredWidth: 250
            spacing: 4
            Repeater {
                model: kr.keys.split("+")
                StyledRect {
                    required property string modelData
                    implicitWidth: k.implicitWidth + 14
                    implicitHeight: 26
                    radius: Theme.rounding.small
                    color: Theme.tint(Theme.colors.m3secondaryContainer)
                    StyledText { id: k; anchors.centerIn: parent; text: parent.modelData; size: "small"; font.family: Theme.monoFamily; color: Theme.colors.m3onSecondaryContainer }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: 0
            StyledText { Layout.fillWidth: true; text: kr.text; elide: Text.ElideRight; color: Theme.colors.m3onSurface }
            StyledText { Layout.fillWidth: true; visible: kr.note !== ""; text: kr.note; size: "small"; wrapMode: Text.Wrap; color: Theme.colors.m3tertiary }
        }
    }
}
