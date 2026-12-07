import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.components
import "../../lib/colorpick.js" as C
import "../../lib/palette.js" as Palette
import qs.services

// Create / edit a user colour theme: name + 6 base colours (the full M3 palette is derived),
// each set with the colour picker; live preview card; saved to appearance.userThemes.
StyledRect {
    id: root

    property string editKey: ""            // "" = new theme
    property string name: I18n.tr("Theme của tôi")
    property var base: ({ bg: "#1b1d23", fg: "#e2e2e9", accent: "#a8c7fa", accent2: "#f5b8d8", accent3: "#9ee2b5", error: "#ffb4ab" })
    property string field: "accent"
    signal done

    readonly property var fields: [
        { k: "bg", t: I18n.tr("Nền") }, { k: "fg", t: I18n.tr("Chữ") }, { k: "accent", t: I18n.tr("Màu chính") },
        { k: "accent2", t: I18n.tr("Màu phụ") }, { k: "accent3", t: I18n.tr("Màu thứ ba") }, { k: "error", t: I18n.tr("Lỗi") }
    ]
    readonly property var preview: Palette.fromBase(base)

    function load(key: string): void {
        const users = Config.get("appearance.userThemes", ({}));
        editKey = key;
        if (key && users[key]) { name = users[key].label; base = Object.assign({}, users[key].dark); }
        field = "accent";
    }
    function setColor(hex: string): void { const b = Object.assign({}, base); b[field] = hex; base = b; }
    function save(): void {
        const users = Object.assign({}, Config.get("appearance.userThemes", ({})));
        const key = editKey || C.userThemeKey(name, users);
        users[key] = { label: name.trim() || I18n.tr("Theme của tôi"), dark: base };
        Config.set("appearance.userThemes", users);
        Config.set("appearance.preset", key);
        Config.set("appearance.colorSource", "preset");
        done();
    }

    Layout.fillWidth: true
    implicitHeight: col.implicitHeight + Theme.padding.large * 2
    radius: Theme.rounding.large
    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)

    ColumnLayout {
        id: col
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.top: parent.top
        anchors.margins: Theme.padding.large
        spacing: Theme.spacing.normal

        RowLayout {
            Layout.fillWidth: true
            MaterialIcon { icon: "palette"; color: Theme.colors.m3primary }
            StyledText { text: root.editKey ? I18n.tr("Sửa theme") : I18n.tr("Tạo theme mới"); font.weight: Font.Bold }
            Item { Layout.fillWidth: true }
            TextBox { boxWidth: 220; text: root.name; placeholder: I18n.tr("Tên theme"); onCommitted: t => root.name = t }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.large

            // Base colours list
            ColumnLayout {
                Layout.preferredWidth: 220
                spacing: 4
                Repeater {
                    model: root.fields
                    StyledRect {
                        id: fr
                        required property var modelData
                        readonly property bool sel: root.field === modelData.k
                        Layout.fillWidth: true
                        implicitHeight: 38
                        radius: Theme.rounding.normal
                        color: sel ? Qt.alpha(Theme.colors.m3primary, 0.18) : "transparent"
                        RowLayout {
                            anchors.fill: parent
                            anchors.leftMargin: Theme.padding.normal
                            anchors.rightMargin: Theme.padding.normal
                            Rectangle { implicitWidth: 22; implicitHeight: 22; radius: 6; color: root.base[fr.modelData.k]; border.width: 1; border.color: Theme.colors.m3outlineVariant }
                            StyledText { Layout.fillWidth: true; text: fr.modelData.t }
                            StyledText { text: root.base[fr.modelData.k]; size: "small"; font.family: Theme.monoFamily; color: Theme.colors.m3onSurfaceVariant }
                        }
                        StateLayer { radius: fr.radius; onActivated: root.field = fr.modelData.k }
                    }
                }
            }

            ColorPicker {
                Layout.fillWidth: true
                value: root.base[root.field]
                onPicked: hex => root.setColor(hex)
            }

            // Live preview of the derived palette
            Rectangle {
                Layout.preferredWidth: 200
                Layout.fillHeight: true
                radius: Theme.rounding.large
                color: root.preview.m3surface
                border.width: 1
                border.color: root.preview.m3outlineVariant
                ColumnLayout {
                    anchors.fill: parent
                    anchors.margins: Theme.padding.normal
                    spacing: 6
                    Text { textFormat: Text.PlainText; text: I18n.tr("Xem trước"); color: root.preview.m3onSurface; font.bold: true; font.family: Theme.fontFamily }
                    Rectangle {
                        Layout.fillWidth: true; implicitHeight: 34; radius: 17; color: root.preview.m3primary
                        Text { textFormat: Text.PlainText; anchors.centerIn: parent; text: I18n.tr("Nút chính"); color: root.preview.m3onPrimary; font.family: Theme.fontFamily }
                    }
                    Rectangle {
                        Layout.fillWidth: true; implicitHeight: 34; radius: 17; color: root.preview.m3secondaryContainer
                        Text { textFormat: Text.PlainText; anchors.centerIn: parent; text: I18n.tr("Phụ"); color: root.preview.m3onSecondaryContainer; font.family: Theme.fontFamily }
                    }
                    Rectangle {
                        Layout.fillWidth: true; implicitHeight: 40; radius: 10; color: root.preview.m3surfaceContainerHigh
                        Text { textFormat: Text.PlainText; anchors.centerIn: parent; text: I18n.tr("Thẻ · ") + I18n.tr("chữ phụ"); color: root.preview.m3onSurfaceVariant; font.family: Theme.fontFamily }
                    }
                    Row {
                        spacing: 4
                        Repeater { model: ["m3primary", "m3secondary", "m3tertiary", "m3error"]; Rectangle { required property string modelData; width: 18; height: 18; radius: 9; color: root.preview[modelData] } }
                    }
                    Item { Layout.fillHeight: true }
                }
            }
        }

        RowLayout {
            Layout.alignment: Qt.AlignRight
            Chip { text: I18n.tr("Huỷ"); onClicked: root.done() }
            Chip { text: I18n.tr("Lưu & dùng"); icon: "check"; selected: true; onClicked: root.save() }
        }
    }
}
