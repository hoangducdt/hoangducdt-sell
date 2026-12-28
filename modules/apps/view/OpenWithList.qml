import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../../lib/mimeapps.js" as M

StyledRect {
    id: root

    property var handlers: []
    property string self: "dev.hoangducdt.sell.view"
    readonly property var apps: M.candidates(DesktopEntries.applications.values.filter(a => !a.noDisplay), "", handlers).filter(a => a.id !== self)
    signal picked(string id)

    width: 300
    height: col.implicitHeight + Theme.padding.normal * 2
    radius: Theme.rounding.normal
    color: Theme.colors.m3surfaceContainerHigh

    ColumnLayout {
        id: col
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.normal }
        spacing: 0
        Repeater {
            model: root.apps
            MenuRow {
                required property var modelData
                iconSource: Quickshell.iconPath(modelData.icon, true)
                label: modelData.name
                onActivated: root.picked(modelData.id)
            }
        }
        StyledText { visible: root.apps.length === 0; Layout.fillWidth: true; text: I18n.tr("Không có ứng dụng nào khác mở được loại này"); wrapMode: Text.Wrap }
    }
}
