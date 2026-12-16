import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// 6.71.1: the picker's "Online" filter — wallpapers from the web (services/OnlineWalls.qml). Source chips,
// a strip of thumbnails that loads more near its end; a click picks a picture, a second click (or Enter)
// downloads it and makes it the wallpaper on the picker's screens. The search box asks Wallhaven.
ColumnLayout {
    id: root

    property string query: ""
    property var targets: []
    readonly property var cur: OnlineWalls.items[view.currentIndex] ?? null
    spacing: Theme.spacing.small

    function start(): void { if (!OnlineWalls.items.length && !OnlineWalls.busy) OnlineWalls.load(OnlineWalls.source, query); }
    function apply(): void { if (cur) OnlineWalls.download(cur, true, targets); }
    function step(d: int): void { d > 0 ? view.incrementCurrentIndex() : view.decrementCurrentIndex(); }
    // typing asks Wallhaven (after a pause)
    onQueryChanged: queryWait.restart()
    Timer { id: queryWait; interval: 700; onTriggered: if (root.visible && root.query.trim()) OnlineWalls.load("wallhaven", root.query) }

    RowLayout {
        Layout.alignment: Qt.AlignHCenter
        spacing: Theme.spacing.small
        Repeater {
            model: [{ id: "bing", label: "Bing" }, { id: "wallhaven", label: "Wallhaven" }, { id: "wikimedia", label: "Wikimedia" }]
            Chip {
                required property var modelData
                text: modelData.label
                selected: OnlineWalls.source === modelData.id
                onClicked: OnlineWalls.load(modelData.id, modelData.id === "wallhaven" ? root.query : "")
            }
        }
        MaterialIcon {
            visible: OnlineWalls.busy
            icon: "progress_activity"
            color: Theme.colors.m3primary
            RotationAnimator on rotation { from: 0; to: 360; duration: Theme.duration("extraLarge"); loops: Animation.Infinite; running: OnlineWalls.busy && !Theme.calm }
        }
    }

    // the same carousel as the library's (WallpaperPicker view + WallpaperCard): skewed cards, the centred
    // one larger, its name under it
    ListView {
        id: view
        readonly property real cardW: 220
        readonly property real baseH: 140
        readonly property real skew: -0.28
        Layout.fillWidth: true
        Layout.preferredHeight: baseH * 1.6 + Theme.spacing.large + 28
        orientation: ListView.Horizontal
        clip: true
        cacheBuffer: 1200
        boundsBehavior: Flickable.StopAtBounds
        highlightRangeMode: ListView.StrictlyEnforceRange
        preferredHighlightBegin: width / 2 - cardW * 0.8
        preferredHighlightEnd: width / 2 + cardW * 0.8
        highlightMoveDuration: Theme.duration("normal")
        model: OnlineWalls.items
        // near the end: the next page
        onCurrentIndexChanged: if (currentIndex >= count - 3) OnlineWalls.more()

        delegate: Item {
            id: tile
            required property var modelData
            required property int index
            readonly property bool isCurrent: ListView.isCurrentItem
            readonly property string st: OnlineWalls.stateOf(modelData)
            width: isCurrent ? view.cardW * 1.6 : view.cardW
            height: view.height
            Behavior on width { Anim { kind: "fastSpatial" } }

            SkewClip {
                id: card
                property real h: tile.isCurrent ? view.baseH * 1.6 : view.baseH
                anchors.centerIn: parent
                anchors.horizontalCenterOffset: -view.skew * h / 2
                width: parent.width - Theme.spacing.normal
                height: h
                opacity: tile.isCurrent ? 1 : 0.8
                skew: view.skew
                fill: Theme.colors.m3surfaceContainerHigh
                borderWidth: tile.isCurrent ? 3 : 1
                borderColor: tile.isCurrent ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3primary, 0.35)
                Behavior on h { Anim { kind: "fastSpatial" } }
                Behavior on opacity { Anim { kind: "effects" } }

                Image {
                    anchors.fill: parent
                    source: tile.modelData.thumb
                    sourceSize: Qt.size(480, 300)
                    fillMode: Image.PreserveAspectCrop
                    asynchronous: true
                    opacity: status === Image.Ready ? 1 : 0
                    Behavior on opacity { Anim { kind: "effects" } }
                }
                overlay: [
                    // download state, clear of the slanted right edge (like the library's badges)
                    StyledRect {
                        visible: tile.st !== ""
                        anchors.top: parent.top
                        anchors.right: parent.right
                        anchors.topMargin: Theme.padding.normal
                        anchors.rightMargin: Theme.padding.normal + Math.abs(view.skew) * (Theme.padding.normal + 26)
                        width: 26; height: 26; radius: 13
                        color: Qt.alpha(Theme.colors.m3surface, 0.75)
                        MaterialIcon {
                            anchors.centerIn: parent
                            icon: ({ queued: "schedule", loading: "downloading", done: "check_circle", failed: "error" })[tile.st] ?? ""
                            fill: 1; font.pixelSize: Theme.fontSize.normal + 1
                            color: tile.st === "failed" ? Theme.colors.m3error : Theme.colors.m3primary
                        }
                    },
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        containmentMask: QtObject { function contains(p: point): bool { return card.inShape(Qt.point(p.x + card.x0, p.y)); } }
                        onClicked: { Sounds.play("tick"); if (tile.isCurrent) root.apply(); else view.currentIndex = tile.index; }
                    }
                ]
            }
            StyledText {
                visible: tile.isCurrent
                anchors.top: card.bottom
                anchors.topMargin: Theme.spacing.small
                anchors.horizontalCenter: parent.horizontalCenter
                width: parent.width
                horizontalAlignment: Text.AlignHCenter
                elide: Text.ElideRight
                text: (tile.modelData.title || tile.modelData.source) + " · " + tile.modelData.w + "×" + tile.modelData.h
                size: "small"
                color: Theme.colors.m3onSurfaceVariant
            }
        }
        WheelStepper { onStep: d => root.step(d > 0 ? -1 : 1) }

        StyledText {
            anchors.centerIn: parent
            visible: !OnlineWalls.busy && OnlineWalls.items.length === 0
            text: OnlineWalls.error === "network" ? I18n.tr("Không tải được — kiểm tra kết nối mạng") : I18n.tr("Không có kết quả")
            color: Theme.colors.m3onSurfaceVariant
        }
    }

    // what the picked picture is, where it comes from
    Row {
        Layout.alignment: Qt.AlignHCenter
        spacing: Theme.spacing.small
        StyledText {
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(implicitWidth, root.width - 340)
            elide: Text.ElideRight
            text: root.cur?.credit ?? ""
            size: "small"; color: Theme.colors.m3onSurfaceVariant
        }
        Chip { visible: !!root.cur?.page; text: I18n.tr("Trang gốc"); icon: "open_in_new"; onClicked: Qt.openUrlExternally(root.cur.page) }
        Chip { visible: !!root.cur; text: I18n.tr("Tải và đặt"); icon: "download"; onClicked: root.apply() }
    }
}
