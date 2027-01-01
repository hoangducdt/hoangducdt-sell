import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/gameprofiles.js" as P
import "../../lib/rgb.js" as R

StyledRect {
    id: card

    property string key
    readonly property var prof: P.clean(GameProfiles.profiles[key])
    readonly property var game: Games.find(key)
    readonly property bool live: GameProfiles.key === key
    readonly property var modes: Rgb.devices.reduce((a, d) => a.concat(d.modes.filter(m => !a.includes(m))), [])
    readonly property var palette: ["FF0000", "FF7A00", "FFD400", "00E05A", "00C8FF", "2D5BFF", "A040FF", "FFFFFF"]

    function put(part: string, v: var): void {
        const p = Object.assign({}, prof);
        if (v === undefined) delete p[part]; else p[part] = v;
        GameProfiles.set(key, p);
    }
    function field(part: string, f: string, v: var): void {
        const o = Object.assign({}, prof[part] ?? {});
        if (v === undefined) delete o[f]; else o[f] = v;
        put(part, Object.keys(o).length ? o : undefined);
    }

    Layout.fillWidth: true
    implicitHeight: col.implicitHeight + Theme.padding.large * 2
    radius: Theme.rounding.normal
    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
    border.width: live ? 2 : 0
    border.color: Theme.colors.m3primary

    ColumnLayout {
        id: col
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.large }
        spacing: Theme.spacing.small

        RowLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.normal
            Image {
                id: cover
                visible: status === Image.Ready
                Layout.preferredWidth: 96; Layout.preferredHeight: 45
                source: card.game?.image ?? ""
                fillMode: Image.PreserveAspectCrop
                sourceSize.width: 192
                asynchronous: true
            }
            MaterialIcon { visible: !cover.visible; icon: "sports_esports"; color: card.live ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant }
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 0
                StyledText { Layout.fillWidth: true; text: card.game?.name ?? card.key; font.weight: Font.DemiBold; elide: Text.ElideRight }
                StyledText { visible: !!card.game; Layout.fillWidth: true; text: card.key; size: "small"; color: Theme.colors.m3outline; elide: Text.ElideRight }
            }
            StyledText { visible: card.live; text: I18n.tr("Đang áp dụng"); size: "small"; color: Theme.colors.m3primary }
            IconButton { icon: "delete"; tooltip: I18n.tr("Xoá hồ sơ"); confirm: I18n.tr("Bấm lần nữa để xoá"); onClicked: GameProfiles.set(card.key, null) }
        }

        Repeater {
            model: [{ part: "gameHud", label: I18n.tr("Game HUD") }, { part: "crosshair", label: I18n.tr("Tâm ngắm") }]
            RowLayout {
                required property var modelData
                spacing: Theme.spacing.small
                StyledText { Layout.preferredWidth: 140; text: modelData.label; color: Theme.colors.m3onSurfaceVariant }
                Chip { text: I18n.tr("Theo cài đặt chung"); selected: card.prof[modelData.part]?.enabled === undefined; onClicked: card.field(modelData.part, "enabled", undefined) }
                Chip { text: I18n.tr("Bật"); selected: card.prof[modelData.part]?.enabled === true; onClicked: card.field(modelData.part, "enabled", true) }
                Chip { text: I18n.tr("Tắt"); selected: card.prof[modelData.part]?.enabled === false; onClicked: card.field(modelData.part, "enabled", false) }
            }
        }
        RowLayout {
            spacing: Theme.spacing.small
            StyledText { Layout.preferredWidth: 140; text: I18n.tr("Kiểu Game HUD"); color: Theme.colors.m3onSurfaceVariant }
            Chip { text: I18n.tr("Theo cài đặt chung"); selected: card.prof.gameHud?.style === undefined; onClicked: card.field("gameHud", "style", undefined) }
            Chip { text: I18n.tr("Bảng"); selected: card.prof.gameHud?.style === "panel"; onClicked: card.field("gameHud", "style", "panel") }
            Chip { text: I18n.tr("Dải"); selected: card.prof.gameHud?.style === "strip"; onClicked: card.field("gameHud", "style", "strip") }
        }
        RowLayout {
            spacing: Theme.spacing.small
            StyledText { Layout.preferredWidth: 140; text: I18n.tr("Chế độ chơi game"); color: Theme.colors.m3onSurfaceVariant }
            StyledSwitch { checked: card.prof.gameMode === true; onToggled: card.put("gameMode", checked ? true : undefined) }
            StyledText { text: I18n.tr("Không làm phiền, giữ màn sáng, hiệu năng cao"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
        }

        StyledText { visible: card.modes.length > 0; text: I18n.tr("Đèn RGB"); color: Theme.colors.m3onSurfaceVariant }
        Flow {
            visible: card.modes.length > 0
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            Chip { text: I18n.tr("Theo cài đặt chung"); selected: !card.prof.rgb; onClicked: card.put("rgb", undefined) }
            Repeater {
                model: card.modes
                Chip {
                    required property string modelData
                    text: modelData
                    selected: card.prof.rgb?.mode === modelData
                    onClicked: card.put("rgb", { mode: modelData, colors: card.prof.rgb?.colors?.length ? card.prof.rgb.colors : [card.palette[0]] })
                }
            }
        }
        Row {
            visible: !!card.prof.rgb && R.usesColor(card.prof.rgb.mode)
            spacing: Theme.spacing.small
            Repeater {
                model: card.palette
                Rectangle {
                    required property string modelData
                    width: 26; height: 26; radius: 13
                    color: "#" + modelData
                    border.width: card.prof.rgb?.colors?.[0] === modelData ? 3 : 1
                    border.color: card.prof.rgb?.colors?.[0] === modelData ? Theme.colors.m3primary : Theme.colors.m3outline
                    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: card.put("rgb", Object.assign({}, card.prof.rgb, { colors: [parent.modelData] })) }
                }
            }
        }
        StyledText {
            visible: card.modes.length === 0
            Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
            text: I18n.tr("Đèn RGB: bật trong Cài đặt → Đèn RGB để chọn hiệu ứng riêng cho game")
        }
    }
}
