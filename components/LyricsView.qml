import QtQuick
import qs.theme
import qs.services
import qs.config

// Synced lyrics: the current line is centred and highlighted, others fade with distance.
Item {
    id: root

    property bool active: true
    property real fontSize: Theme.fontSize.larger
    property int alignment: Text.AlignHCenter
    property bool held: false
    readonly property bool want: active && visible
    onWantChanged: {
        if (want && !held) { held = true; Lyrics.acquire(); }
        else if (!want && held) { held = false; Lyrics.release(); }
    }
    Component.onCompleted: if (want) { held = true; Lyrics.acquire(); }
    Component.onDestruction: if (held) Lyrics.release()

    clip: true

    ListView {
        id: list
        anchors.fill: parent
        visible: Lyrics.lines.length > 0
        model: Lyrics.lines
        currentIndex: Math.max(0, Lyrics.index)
        interactive: false
        highlightRangeMode: ListView.StrictlyEnforceRange
        preferredHighlightBegin: height / 2 - root.fontSize
        preferredHighlightEnd: height / 2 + root.fontSize
        highlightMoveDuration: 350
        spacing: root.fontSize * 0.5
        delegate: Text {
            required property var modelData
            required property int index
            readonly property int dist: Math.abs(index - Lyrics.index)
            width: list.width
            horizontalAlignment: root.alignment
            wrapMode: Text.Wrap
            textFormat: Text.PlainText
            text: modelData.text || "♪"
            font.family: Theme.fontFamily
            font.pixelSize: root.fontSize * (dist === 0 ? 1.12 : 1)
            font.weight: dist === 0 ? Font.Bold : Font.Normal
            color: dist === 0 ? Theme.colors.m3primary : Theme.colors.m3onSurface
            opacity: dist === 0 ? 1 : Math.max(0.2, 0.7 - dist * 0.15)
            Behavior on opacity { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(250 * Theme.animScale) } }
        }
    }
    Flickable {
        anchors.fill: parent
        visible: Lyrics.lines.length === 0 && Lyrics.plain !== ""
        contentHeight: plainText.implicitHeight
        Text {
            id: plainText
            width: parent.width
            horizontalAlignment: root.alignment
            wrapMode: Text.Wrap
            textFormat: Text.PlainText      // lyrics come from the internet
            text: Lyrics.plain
            color: Theme.colors.m3onSurfaceVariant
            font.family: Theme.fontFamily
            font.pixelSize: root.fontSize * 0.85
        }
    }
    Text { textFormat: Text.PlainText;
        anchors.centerIn: parent
        visible: Lyrics.lines.length === 0 && Lyrics.plain === ""
        text: !Config.get("media.lyrics", true) ? I18n.tr("Lời bài hát đang tắt (Cài đặt → Âm thanh)")
            : Lyrics.status === "loading" ? I18n.tr("Đang tìm lời bài hát…") : Media.active ? I18n.tr("Không tìm thấy lời bài hát") : I18n.tr("Không phát gì")
        color: Theme.colors.m3onSurfaceVariant
        font.family: Theme.fontFamily
        font.pixelSize: Theme.fontSize.normal
    }
}
