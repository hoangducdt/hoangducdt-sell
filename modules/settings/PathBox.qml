import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

RowLayout {
    id: root

    property alias text: box.text
    property string placeholder: ""
    property int boxWidth: 300
    property bool folder: false
    property var filters: []
    property string title: ""
    signal committed(string path)

    spacing: Theme.spacing.small

    TextBox {
        id: box
        boxWidth: root.boxWidth
        placeholder: root.placeholder
        onCommitted: t => root.committed(t)
    }
    IconButton {
        icon: root.folder ? "folder_open" : "file_open"
        tooltip: root.folder ? I18n.tr("Chọn thư mục") : I18n.tr("Chọn tệp")
        type: "tonal"
        padding: 6
        enabled: !FilePicker.busy
        onClicked: FilePicker.pick({ folder: root.folder, title: root.title, start: box.text || root.placeholder, filters: root.filters },
            p => { if (p) { box.text = p; root.committed(p); } })
    }
}
