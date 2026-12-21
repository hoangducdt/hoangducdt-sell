import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

StyledRect {
    id: root
    property var field: ({})
    property var value: undefined
    property string title: ""
    property string desc: ""
    property var enumLabels: ({})
    property string icon: ""
    property color iconColor: Theme.colors.m3primary
    readonly property bool isSet: value !== undefined
    signal changedTo(var value)
    signal cleared
    Layout.fillWidth: true
    implicitHeight: col.implicitHeight + 16
    radius: Theme.rounding.small
    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
    border.width: isSet ? 1 : 0
    border.color: Qt.alpha(Theme.colors.m3primary, 0.35)

    ColumnLayout {
        id: col
        anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
        anchors.margins: 8; anchors.leftMargin: 12
        spacing: 4
        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            ColumnLayout {
                Layout.fillWidth: true
                Layout.preferredWidth: 1
                spacing: 0
                RowLayout {
                    Layout.fillWidth: true
                    spacing: 6
                    MaterialIcon { visible: root.icon !== ""; icon: root.icon; fill: 1; color: root.iconColor; font.pixelSize: Theme.fontSize.large }
                    StyledText { visible: root.title !== ""; text: root.title; font.weight: Font.DemiBold }
                    StyledText { Layout.fillWidth: true; text: root.field.key ?? ""; font.family: Theme.monoFamily; font.weight: root.title ? Font.Normal : Font.DemiBold; size: root.title ? "small" : "normal"; color: root.title ? Theme.colors.m3outline : Theme.colors.m3onSurface; elide: Text.ElideRight }
                }
                StyledText { visible: text !== ""; Layout.fillWidth: true; text: root.desc || (root.field.desc ?? ""); size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap }
            }
            StyledText { visible: !root.isSet && root.field.kind !== "object"; text: I18n.tr("mặc định"); size: "small"; color: Theme.colors.m3outline }
            StyledSwitch {
                visible: root.field.kind === "boolean"
                checked: root.isSet ? root.value === true : root.field.def === true
                onToggled: root.changedTo(checked)
            }
            TextBox {
                visible: root.field.kind === "string" || root.field.kind === "number" || (root.field.kind === "enum" && root.field.free)
                boxWidth: 220
                text: root.isSet && typeof root.value !== "object" ? String(root.value) : ""
                placeholder: root.field.kind === "number" ? I18n.tr("số") : "…"
                onCommitted: t => {
                    const v = t.trim();
                    if (v === "") { if (root.isSet) root.cleared(); return; }
                    if (root.field.kind === "number") { const n = Number(v); if (isFinite(n)) root.changedTo(n); }
                    else root.changedTo(t);
                }
            }
            IconButton { visible: root.isSet; icon: "restart_alt"; padding: 4; onClicked: root.cleared() }
        }
        Flow {
            visible: root.field.kind === "enum"
            Layout.fillWidth: true
            spacing: 6
            Repeater {
                model: root.field.kind === "enum" ? root.field.enum : []
                Chip {
                    required property var modelData
                    text: root.enumLabels[modelData] ?? String(modelData)
                    selected: root.value === modelData
                    onClicked: root.changedTo(modelData)
                }
            }
        }
        ListEditor {
            visible: root.field.kind === "list"
            values: root.field.kind === "list" && Array.isArray(root.value) ? root.value : []
            onEdited: l => l.length ? root.changedTo(l) : root.cleared()
        }
        TextBox {
            visible: root.field.kind === "json"
            Layout.fillWidth: true
            boxWidth: 200
            text: root.isSet ? JSON.stringify(root.value) : ""
            placeholder: "JSON"
            onCommitted: t => { try { root.changedTo(JSON.parse(t)); } catch (e) {} }
        }
    }
}
