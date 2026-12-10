import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// "+ key value" row for the config editors.
RowLayout {
    id: root
    property string hint: ""
    signal added(string key, string value)
    Layout.fillWidth: true
    spacing: 6
    TextBox { id: k; boxWidth: 180; placeholder: I18n.tr("+ khoá") }
    TextBox { id: v; Layout.fillWidth: true; boxWidth: 140; placeholder: root.hint }
    Chip {
        text: I18n.tr("Thêm"); icon: "add"
        onClicked: { const kk = k.text.trim(); if (!kk) return; root.added(kk, v.text.trim()); k.text = ""; v.text = ""; }
    }
}
