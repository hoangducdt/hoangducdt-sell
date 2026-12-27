import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/viewer.js" as V
import "../../../lib/localsend.js" as Ls
import "../../../lib/datefmt.js" as D

StyledRect {
    id: root

    property string file: ""
    property var info: null
    property size pixels
    readonly property var rows: [
        [I18n.tr("Tên"), V.nameOf(file)],
        [I18n.tr("Thư mục"), V.dirOf(file)],
        [I18n.tr("Kích thước"), pixels.width > 0 ? pixels.width + " × " + pixels.height : "—"],
        [I18n.tr("Cỡ tệp"), info ? Ls.sizeText(info.size) : "—"],
        [I18n.tr("Loại"), info?.mime || "—"],
        [I18n.tr("Sửa lần cuối"), info ? D.fmt(new Date(info.mtime), "d MMMM yyyy, HH:mm", I18n.lang) : "—"]
    ]

    width: 320
    height: col.implicitHeight + Theme.padding.large * 2
    radius: Theme.rounding.normal
    color: Theme.colors.m3surfaceContainer

    Column {
        id: col
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.large }
        spacing: Theme.spacing.normal
        Repeater {
            model: root.rows
            Column {
                id: row
                required property var modelData
                width: col.width
                StyledText { width: parent.width; text: row.modelData[0]; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                StyledText { width: parent.width; text: row.modelData[1]; wrapMode: Text.WrapAnywhere; maximumLineCount: 4 }
            }
        }
    }
}
