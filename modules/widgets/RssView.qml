import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../lib/rss.js" as R

// 6.73.3: the newest items of an RSS / Atom feed (services/Feeds.qml); a click opens the item's
// link in the browser. Held (fetched) only while the widget runs.
Item {
    id: root
    required property Item body
    readonly property string url: String(body.op("url") ?? "").trim()
    readonly property var feed: Feeds.feeds[url] ?? null
    readonly property real px: body.op("size") ?? 14
    readonly property real pad: body.op("card") === true ? Theme.padding.large : 0

    // hold the feed of `url` while live (a new URL: the old one is let go)
    property string held: ""
    readonly property string want: body.live && R.validUrl(url) ? url : ""
    onWantChanged: sync()
    Component.onCompleted: sync()
    Component.onDestruction: if (held) Feeds.release(held)
    function sync(): void {
        if (held === want) return;
        if (held) Feeds.release(held);
        held = want;
        if (held) Feeds.acquire(held);
    }
    SystemClock { id: ck; precision: SystemClock.Minutes }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: root.pad
        spacing: 4
        RowLayout {
            Layout.fillWidth: true
            spacing: 6
            MaterialIcon { icon: "rss_feed"; fill: 1; font.pixelSize: root.px * 1.3; color: root.body.pal.m3primary }
            StyledText {
                Layout.fillWidth: true
                text: root.feed?.title || (R.validUrl(root.url) ? root.url.replace(/^https?:\/\//, "") : I18n.tr("Tin RSS"))
                textFormat: Text.PlainText
                elide: Text.ElideRight
                font.pixelSize: root.px * 1.1
                font.weight: Font.Bold
                color: root.body.pal.m3primary
            }
            MaterialIcon {
                visible: !!root.feed?.error
                icon: "cloud_off"
                font.pixelSize: root.px
                color: root.body.pal.m3onSurfaceVariant
            }
        }
        StyledText {
            visible: !R.validUrl(root.url) || (!!root.feed && !root.feed.items.length) || !root.feed
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            text: !R.validUrl(root.url) ? I18n.tr("Nhập địa chỉ RSS / Atom trong chế độ chỉnh widget")
                : !root.feed ? I18n.tr("Đang tải…")
                : root.feed.error === "format" ? I18n.tr("Địa chỉ này không phải nguồn RSS / Atom")
                : root.feed.error ? I18n.tr("Không tải được nguồn tin") : I18n.tr("Chưa có tin")
            font.pixelSize: root.px
            color: root.body.pal.m3onSurfaceVariant
        }
        ListView {
            id: list
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 2
            boundsBehavior: Flickable.StopAtBounds
            model: (root.feed?.items ?? []).slice(0, Math.max(1, root.body.op("count") ?? 6))
            delegate: Item {
                id: row
                required property var modelData
                width: list.width
                height: line.implicitHeight + 6
                StateLayer {
                    radius: Theme.rounding.small
                    color: root.body.pal.m3primary
                    disabled: !row.modelData.link
                    onActivated: Qt.openUrlExternally(row.modelData.link)
                }
                RowLayout {
                    id: line
                    anchors.left: parent.left; anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    anchors.leftMargin: 4; anchors.rightMargin: 4
                    spacing: 8
                    StyledText {
                        Layout.fillWidth: true
                        text: row.modelData.title || "—"
                        textFormat: Text.PlainText
                        elide: Text.ElideRight
                        font.pixelSize: root.px
                        color: root.body.pal.m3onSurface
                    }
                    StyledText {
                        visible: text !== ""
                        text: R.ago(row.modelData.date, ck.date.getTime(), s => I18n.tr(s))
                        font.pixelSize: root.px * 0.8
                        color: root.body.pal.m3onSurfaceVariant
                    }
                }
            }
        }
    }
}
