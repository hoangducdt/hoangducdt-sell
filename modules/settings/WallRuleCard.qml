import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/wallpaper.js" as W
import "../../lib/wallrules.js" as R

// 6.99.2: one wallpaper rule (wallpaper.rules[index], lib/wallrules.js) — its name, ALL / ANY, on / off,
// its conditions (each with its own visual picker) and its playlist (pictures and folders, thumbnails).
// Every change writes the whole list back.
StyledRect {
    id: card

    required property var rule
    required property int index
    required property int count

    function write(r: var): void {
        const list = R.normalize(Config.get("wallpaper.rules", []));
        list[index] = r;
        Config.set("wallpaper.rules", list);
    }
    function patch(o: var): void { write(Object.assign({}, rule, o)); }
    function setCond(i: int, c: var): void { const cs = rule.conds.slice(); cs[i] = c; patch({ conds: cs }); }
    function move(d: int): void {
        const list = R.normalize(Config.get("wallpaper.rules", []));
        const j = index + d;
        if (j < 0 || j >= list.length) return;
        const t = list[index]; list[index] = list[j]; list[j] = t;
        Config.set("wallpaper.rules", list);
    }
    function remove(): void { Config.set("wallpaper.rules", R.normalize(Config.get("wallpaper.rules", [])).filter((_, i) => i !== index)); }
    function addWall(p: string): void { if (p && rule.walls.indexOf(p) < 0) patch({ walls: rule.walls.concat([p]) }); }

    readonly property bool live: Wallpaper.ruleIdx === index
    readonly property var kinds: [
        { kind: "time", icon: "schedule", label: I18n.tr("Giờ"), add: { kind: "time", from: "08:00", to: "17:00" } },
        { kind: "sun", icon: "wb_twilight", label: I18n.tr("Mặt trời"), add: { kind: "sun", is: "night" } },
        { kind: "weather", icon: "partly_cloudy_day", label: I18n.tr("Thời tiết"), add: { kind: "weather", is: "rain" } },
        { kind: "power", icon: "power", label: I18n.tr("Nguồn điện"), add: { kind: "power", is: "battery" } },
        { kind: "battery", icon: "battery_3_bar", label: I18n.tr("Pin yếu"), add: { kind: "battery", below: 20 } },
        { kind: "screens", icon: "desktop_windows", label: I18n.tr("Số màn"), add: { kind: "screens", min: 2 } },
        { kind: "output", icon: "monitor", label: I18n.tr("Màn đang cắm"), add: { kind: "output", has: "" } }
    ]
    function kindOf(k: string): var { return kinds.find(x => x.kind === k) ?? kinds[0]; }

    Layout.fillWidth: true
    implicitHeight: col.implicitHeight + Theme.padding.large * 2
    radius: Theme.rounding.normal
    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
    border.width: live ? 2 : 0
    border.color: Theme.colors.m3primary
    opacity: rule.off ? 0.6 : 1

    ColumnLayout {
        id: col
        x: Theme.padding.large
        y: Theme.padding.large
        width: parent.width - Theme.padding.large * 2
        spacing: Theme.spacing.normal

        // ── name, ALL / ANY, on, order, delete ──
        RowLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            TextBox {
                boxWidth: 200
                text: card.rule.name
                placeholder: I18n.tr("Tên quy tắc")
                onCommitted: t => { if (t.trim() !== card.rule.name) card.patch({ name: t.trim() }); }
            }
            Segmented {
                value: card.rule.match
                options: [{ value: "all", label: I18n.tr("Đủ mọi điều kiện") }, { value: "any", label: I18n.tr("Một điều kiện bất kỳ") }]
                onPicked: v => card.patch({ match: v })
            }
            StyledText {
                visible: card.live
                text: I18n.tr("Đang dùng"); size: "small"; color: Theme.colors.m3primary; font.weight: Font.DemiBold
            }
            Item { Layout.fillWidth: true }
            IconButton { icon: "arrow_upward"; padding: 4; tooltip: I18n.tr("Lên trên (ưu tiên hơn)"); disabled: card.index === 0; onClicked: card.move(-1) }
            IconButton { icon: "arrow_downward"; padding: 4; tooltip: I18n.tr("Xuống dưới"); disabled: card.index === card.count - 1; onClicked: card.move(1) }
            IconButton { icon: "delete"; padding: 4; tooltip: I18n.tr("Xoá quy tắc"); onClicked: card.remove() }
            StyledSwitch { checked: !card.rule.off; onToggled: card.patch({ off: !checked }) }
        }

        // ── conditions ──
        Repeater {
            model: card.rule.conds
            RowLayout {
                id: crow
                required property var modelData
                required property int index
                readonly property var c: modelData
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                MaterialIcon { icon: card.kindOf(crow.c.kind).icon; color: Theme.colors.m3primary }
                StyledText { Layout.preferredWidth: 110; text: card.kindOf(crow.c.kind).label; elide: Text.ElideRight }

                // time: from – to
                TextBox {
                    visible: crow.c.kind === "time"; boxWidth: 90; text: crow.c.from ?? ""; placeholder: "08:00"
                    onCommitted: t => { if (t !== crow.c.from) card.setCond(crow.index, { kind: "time", from: t, to: crow.c.to }); }
                }
                StyledText { visible: crow.c.kind === "time"; text: "–" }
                TextBox {
                    visible: crow.c.kind === "time"; boxWidth: 90; text: crow.c.to ?? ""; placeholder: "17:00"
                    onCommitted: t => { if (t !== crow.c.to) card.setCond(crow.index, { kind: "time", from: crow.c.from, to: t }); }
                }
                // sun / weather / power: chips with icons
                Repeater {
                    model: crow.c.kind === "sun" ? [
                        { v: "day", icon: "light_mode", label: I18n.tr("Ban ngày") }, { v: "night", icon: "dark_mode", label: I18n.tr("Ban đêm") },
                        { v: "dawn", icon: "wb_twilight", label: I18n.tr("Bình minh") }, { v: "dusk", icon: "wb_twilight", label: I18n.tr("Hoàng hôn") }
                    ] : crow.c.kind === "weather" ? [
                        { v: "clear", icon: "clear_day", label: I18n.tr("Trời quang") }, { v: "cloudy", icon: "cloud", label: I18n.tr("Có mây") },
                        { v: "fog", icon: "foggy", label: I18n.tr("Sương mù") }, { v: "rain", icon: "rainy", label: I18n.tr("Mưa") },
                        { v: "snow", icon: "weather_snowy", label: I18n.tr("Tuyết") }, { v: "storm", icon: "thunderstorm", label: I18n.tr("Dông") }
                    ] : crow.c.kind === "power" ? [
                        { v: "battery", icon: "battery_5_bar", label: I18n.tr("Dùng pin") }, { v: "ac", icon: "power", label: I18n.tr("Cắm sạc") }
                    ] : []
                    Chip {
                        required property var modelData
                        text: modelData.label; icon: modelData.icon
                        selected: crow.c.is === modelData.v
                        onClicked: card.setCond(crow.index, { kind: crow.c.kind, is: modelData.v })
                    }
                }
                // battery below / screens at least
                ValueSlider {
                    visible: crow.c.kind === "battery"
                    Layout.preferredWidth: 220
                    from: 5; to: 95; stepSize: 5; suffix: " %"
                    value: crow.c.below ?? 20
                    onMoved: v => card.setCond(crow.index, { kind: "battery", below: Math.round(v) })
                }
                ValueSlider {
                    visible: crow.c.kind === "screens"
                    Layout.preferredWidth: 220
                    from: 1; to: 4; stepSize: 1
                    value: crow.c.min ?? 2
                    onMoved: v => card.setCond(crow.index, { kind: "screens", min: Math.round(v) })
                }
                TextBox {
                    visible: crow.c.kind === "output"; boxWidth: 260; text: crow.c.has ?? ""
                    placeholder: I18n.tr("Tên / hãng / model, vd. HDMI, Dell")
                    onCommitted: t => { if (t !== crow.c.has) card.setCond(crow.index, { kind: "output", has: t }); }
                }
                Item { Layout.fillWidth: true }
                IconButton {
                    icon: "close"; padding: 4; tooltip: I18n.tr("Bỏ điều kiện")
                    onClicked: card.patch({ conds: card.rule.conds.filter((_, i) => i !== crow.index) })
                }
            }
        }
        StyledText {
            visible: card.rule.conds.length === 0
            text: I18n.tr("Chưa có điều kiện — quy tắc chưa bao giờ đúng")
            size: "small"; color: Theme.colors.m3onSurfaceVariant
        }
        Flow {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            visible: card.rule.conds.length < R.MAX_CONDS
            Repeater {
                model: card.kinds
                Chip {
                    required property var modelData
                    text: "+ " + modelData.label; icon: modelData.icon
                    onClicked: card.patch({ conds: card.rule.conds.concat([modelData.add]) })
                }
            }
        }

        // ── playlist ──
        Flow {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            Repeater {
                model: card.rule.walls
                StyledRect {
                    id: wall
                    required property string modelData
                    readonly property bool isDir: W.kind(modelData) === null
                    width: 132; height: 80
                    radius: Theme.rounding.small
                    color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
                    clip: true
                    Image {
                        visible: !wall.isDir
                        anchors.fill: parent
                        source: wall.isDir ? "" : W.kind(wall.modelData) === "video" ? Thumbs.get(wall.modelData) : W.fileUrl(wall.modelData)
                        sourceSize: Qt.size(264, 160)
                        fillMode: Image.PreserveAspectCrop
                        asynchronous: true
                    }
                    ColumnLayout {
                        visible: wall.isDir
                        anchors.centerIn: parent
                        width: parent.width - 12
                        spacing: 0
                        MaterialIcon { Layout.alignment: Qt.AlignHCenter; icon: "folder"; color: Theme.colors.m3primary }
                        StyledText {
                            Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter; elide: Text.ElideMiddle; size: "small"
                            text: W.baseName(wall.modelData) + " · " + R.pool([wall.modelData], Wallpaper.files).length
                        }
                    }
                    IconButton {
                        anchors.right: parent.right; anchors.top: parent.top; anchors.margins: 2
                        icon: "close"; padding: 2; type: "tonal"
                        tooltip: I18n.tr("Bỏ khỏi danh sách")
                        onClicked: card.patch({ walls: card.rule.walls.filter(w => w !== wall.modelData) })
                    }
                }
            }
            Chip {
                text: I18n.tr("Thêm hình"); icon: "add_photo_alternate"
                enabled: !FilePicker.busy
                onClicked: FilePicker.pick({ start: Wallpaper.dirs[0] ?? "~/Pictures" }, p => card.addWall(p))
            }
            Chip {
                text: I18n.tr("Thêm thư mục"); icon: "create_new_folder"
                enabled: !FilePicker.busy
                onClicked: FilePicker.pick({ folder: true, start: Wallpaper.dirs[0] ?? "~/Pictures" }, p => card.addWall(p))
            }
            Chip {
                visible: Wallpaper.current !== "" && card.rule.walls.indexOf(Wallpaper.current) < 0
                text: I18n.tr("Thêm hình đang dùng"); icon: "wallpaper"
                onClicked: card.addWall(Wallpaper.current)
            }
        }
    }
}
