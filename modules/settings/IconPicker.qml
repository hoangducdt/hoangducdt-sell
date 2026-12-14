import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/materialicons.js" as MI
import "../../lib/iconpick.js" as IP

// Pick a Material Symbols icon without knowing its name (5.86): every icon of the font, browsed by
// category, as tiles (icon + name) or as a list (icon, name, categories), filtered as you type — by part
// of the name or by an everyday / Vietnamese word ("âm lượng", "pin", "nhiệt độ": lib/iconpick.js WORDS).
// Enter takes the first match. Used by Settings → Bar → custom modules.
ColumnLayout {
    id: root

    property string value: ""            // the icon in use (highlighted)
    property string view: "grid"         // grid | list
    property string cat: "all"
    signal picked(string name)

    readonly property var idx: IP.index(MI.CATS, MI.ICONS)
    readonly property var labels: ({
        all: I18n.tr("Tất cả"), actions: I18n.tr("Hành động"), activities: I18n.tr("Hoạt động"), android: "Android",
        media: I18n.tr("Âm thanh & video"), business: I18n.tr("Kinh doanh"), communicate: I18n.tr("Liên lạc"),
        hardware: I18n.tr("Phần cứng"), home: I18n.tr("Nhà"), household: I18n.tr("Đồ gia dụng"), images: I18n.tr("Hình ảnh"),
        maps: I18n.tr("Bản đồ"), privacy: I18n.tr("Riêng tư"), social: I18n.tr("Xã hội"), text: I18n.tr("Văn bản"),
        transit: I18n.tr("Giao thông"), travel: I18n.tr("Du lịch"), ui: I18n.tr("Nút & điều khiển"), other: I18n.tr("Khác")
    })
    readonly property var matches: IP.search(idx, search.text, cat)
    function catsOf(name: string): string { return idx.cats.filter(c => idx.byCat[c].indexOf(name) >= 0).map(c => labels[c] ?? c).join(" · "); }
    function pick(name: string): void { if (name) root.picked(name); }

    spacing: Theme.spacing.small

    RowLayout {
        Layout.fillWidth: true
        spacing: Theme.spacing.normal
        SearchField {
            id: search
            Layout.fillWidth: true
            placeholder: I18n.tr("Tìm icon: tên tiếng Anh hoặc từ thường dùng (âm lượng, pin, nhiệt độ…)")
            field.onAccepted: root.pick(root.matches[0] ?? "")
            Component.onCompleted: field.forceActiveFocus()
        }
        Segmented {
            options: [{ value: "grid", label: I18n.tr("Ô") }, { value: "list", label: I18n.tr("Danh sách") }]
            value: root.view
            onPicked: v => root.view = v
        }
    }
    // the catalogue: Google's categories
    Flow {
        Layout.fillWidth: true
        spacing: 4
        Repeater {
            model: ["all"].concat(root.idx.cats)
            Chip {
                required property string modelData
                text: root.labels[modelData] ?? modelData
                selected: root.cat === modelData
                badge: modelData === "all" ? 0 : root.idx.byCat[modelData].length
                onClicked: root.cat = modelData
            }
        }
    }
    StyledText {
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        size: "small"
        color: Theme.hasMaterialSymbols ? Theme.colors.m3onSurfaceVariant : Theme.colors.m3error
        text: !Theme.hasMaterialSymbols ? I18n.tr("Chưa cài phông Material Symbols — icon hiện thành chữ")
            : root.matches.length + I18n.tr(" icon") + (search.text ? "" : I18n.tr(" — gõ để lọc, Enter chọn icon đầu tiên"))
    }
    StyledRect {
        Layout.fillWidth: true
        implicitHeight: 340
        radius: Theme.rounding.normal
        color: Theme.colors.m3surfaceContainerLow

        GridView {
            id: grid
            visible: root.view === "grid"
            anchors.fill: parent
            anchors.margins: 6
            clip: true
            cellWidth: Math.max(88, width / Math.max(1, Math.floor(width / 96)))
            cellHeight: 76
            model: visible ? root.matches : []
            delegate: StyledRect {
                id: tile
                required property string modelData
                width: grid.cellWidth - 4
                height: grid.cellHeight - 4
                radius: Theme.rounding.normal
                color: modelData === root.value ? Theme.colors.m3secondaryContainer : "transparent"
                ColumnLayout {
                    anchors.fill: parent
                    anchors.margins: 4
                    spacing: 2
                    MaterialIcon { Layout.alignment: Qt.AlignHCenter; icon: tile.modelData; font.pixelSize: 28; color: Theme.colors.m3onSurface }
                    StyledText {
                        Layout.fillWidth: true
                        horizontalAlignment: Text.AlignHCenter
                        elide: Text.ElideMiddle
                        marquee: false
                        text: tile.modelData
                        size: "small"
                        color: Theme.colors.m3onSurfaceVariant
                    }
                }
                StateLayer { anchors.fill: parent; onActivated: root.pick(tile.modelData) }
            }
        }
        ListView {
            id: list
            visible: root.view === "list"
            anchors.fill: parent
            anchors.margins: 6
            clip: true
            model: visible ? root.matches : []
            delegate: StyledRect {
                id: row
                required property string modelData
                width: ListView.view.width
                height: 44
                radius: Theme.rounding.normal
                color: modelData === root.value ? Theme.colors.m3secondaryContainer : "transparent"
                RowLayout {
                    anchors.fill: parent
                    anchors.leftMargin: 10; anchors.rightMargin: 10
                    spacing: 12
                    MaterialIcon { icon: row.modelData; font.pixelSize: 24; color: Theme.colors.m3onSurface }
                    StyledText { text: row.modelData; Layout.preferredWidth: 260; elide: Text.ElideRight; marquee: false }
                    StyledText { Layout.fillWidth: true; text: root.catsOf(row.modelData); size: "small"; color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideRight; marquee: false }
                }
                StateLayer { anchors.fill: parent; onActivated: root.pick(row.modelData) }
            }
        }
    }
}
