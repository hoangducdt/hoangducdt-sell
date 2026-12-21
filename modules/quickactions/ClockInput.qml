import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/datefmt.js" as D
import "../../lib/powertimer.js" as P

RowLayout {
    id: root

    property string action: I18n.tr("Hẹn")
    signal picked(real minutes, string clock)

    readonly property var clock: D.parseClock(field.text)
    readonly property bool bad: field.text.trim() !== "" && clock === null
    function go(): void {
        const m = P.minutesUntil(root.clock, Date.now());
        if (m !== null) root.picked(m, field.text.trim());
    }

    Layout.alignment: Qt.AlignHCenter
    StyledText { text: I18n.tr("Vào lúc"); color: Theme.colors.m3onSurfaceVariant }
    StyledRect {
        implicitWidth: 120; implicitHeight: 38; radius: Theme.rounding.full
        color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
        border.width: root.bad ? 1 : 0
        border.color: Theme.colors.m3error
        TextInput {
            id: field
            anchors.fill: parent
            anchors.leftMargin: 14
            anchors.rightMargin: 10
            verticalAlignment: TextInput.AlignVCenter
            clip: true
            maximumLength: 12
            color: Theme.colors.m3onSurface
            font.family: Theme.fontFamily
            font.pixelSize: Theme.fontSize.normal
            onAccepted: root.go()
            StyledText {
                visible: field.text === ""
                anchors.verticalCenter: parent.verticalCenter
                text: "10:20 " + I18n.tr("CH")
                color: Theme.colors.m3outline
            }
        }
    }
    Chip { text: root.action; selected: true; onClicked: root.go() }
}
