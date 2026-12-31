import QtQuick
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../../lib/filebrowser.js" as FB
import "../../../lib/localsend.js" as LS
import "../../../lib/fileops.js" as O

Item {
    id: root

    property var entry: null
    property var special: ({})
    property var kinds: ({})
    readonly property string kind: FB.previewKind(entry)
    property string text: ""
    property bool binary: false
    property var meta: ({ w: 0, h: 0, taken: 0 })

    function dateOf(ms: real): string { return ms > 0 ? Qt.formatDateTime(new Date(ms), "dd/MM/yyyy HH:mm") : ""; }

    onEntryChanged: {
        text = "";
        binary = false;
        meta = { w: 0, h: 0, taken: 0 };
        if (FB.previewKind(entry) === "text" || FB.previewKind(entry) === "image") pause.restart();
    }

    Timer {
        id: pause
        interval: 120
        onTriggered: {
            const k = FB.previewKind(root.entry);
            if (k === "text") reader.ask(root.entry.p);
            else if (k === "image") metaReader.ask(root.entry.p);
        }
    }
    Process {
        id: reader
        property string base: ""
        property string want: ""
        function ask(p: string): void { want = p; if (!running) { base = p; command = FB.headArgv(FB.realPath(p)); running = true; } }
        stdout: StdioCollector {
            onStreamFinished: {
                if (!root.entry || root.entry.p !== reader.base) return;
                const t = FB.previewText(text);
                root.binary = t === null;
                root.text = t ?? "";
            }
        }
        onExited: if (want !== base) Qt.callLater(() => ask(want))
    }

    Process {
        id: metaReader
        property string base: ""
        property string want: ""
        function ask(p: string): void { want = p; if (!running) { base = p; command = FB.imageMetaArgv(FB.realPath(p)); running = true; } }
        onExited: if (want !== base) Qt.callLater(() => ask(want))
        stdout: StdioCollector { onStreamFinished: if (root.entry && root.entry.p === metaReader.base) root.meta = FB.parseImageMeta(text) }
    }
    Column {
        anchors { fill: parent; margins: Theme.padding.large }
        spacing: Theme.spacing.normal
        visible: root.entry !== null

        Item {
            width: parent.width
            height: Math.min(parent.width, root.height * 0.45)
            Image {
                id: picture
                anchors.fill: parent
                visible: root.kind === "image" && status === Image.Ready
                source: root.kind === "image" ? FB.uri(root.entry.p) + "#" + (root.entry.t || 0) : ""
                sourceSize: Qt.size(width * 2, height * 2)
                fillMode: Image.PreserveAspectFit
                asynchronous: true
                autoTransform: true
            }
            SysIcon {
                anchors.centerIn: parent
                visible: !picture.visible
                size: Math.min(96, parent.height * 0.6)
                names: root.entry ? FB.iconNames(root.entry, root.special) : []
                fallback: root.entry ? FB.icon(root.entry) : "draft"
            }
        }
        StyledText {
            width: parent.width
            text: root.entry ? root.entry.n : ""
            font.weight: Font.Medium
            wrapMode: Text.WrapAnywhere
            maximumLineCount: 3
            elide: Text.ElideRight
            marquee: false
        }
        TextMetrics { id: labelWidth; font.pixelSize: Theme.fontSize.small; text: I18n.tr("Kích thước ảnh") }
        Grid {
            columns: 2
            columnSpacing: Theme.spacing.normal
            rowSpacing: 2
            Repeater {
                model: root.entry ? [
                    [I18n.tr("Loại"), root.entry.d ? I18n.tr("Thư mục") : root.kinds[root.entry.m] || root.entry.m || "—"],
                    [I18n.tr("Kích thước"), root.entry.d ? "—" : LS.sizeText(root.entry.s)],
                    [I18n.tr("Ngày sửa"), root.dateOf(root.entry.t)],
                    [I18n.tr("Vị trí"), FB.shown(FB.parent(root.entry.p) || "/")]
                ].concat(root.meta.w > 0 ? [[I18n.tr("Kích thước ảnh"), root.meta.w + " × " + root.meta.h]] : [])
                 .concat(root.meta.taken > 0 ? [[I18n.tr("Ngày chụp"), root.dateOf(root.meta.taken)]] : [])
                 .concat(O.cloudBadge(root.entry) ? [[I18n.tr("Trạng thái"), I18n.tr(O.cloudBadge(root.entry).label)]] : []).reduce((a, r) => a.concat(r), []) : []
                StyledText {
                    required property string modelData
                    required property int index
                    width: index % 2 ? Math.min(implicitWidth, root.width - Theme.padding.large * 2 - labelWidth.width - Theme.spacing.normal) : implicitWidth
                    wrapMode: index % 2 ? Text.WrapAnywhere : Text.NoWrap
                    text: modelData
                    size: "small"
                    marquee: false
                    color: index % 2 ? Theme.colors.m3onSurface : Theme.colors.m3onSurfaceVariant
                }
            }
        }
        StyledRect {
            visible: root.kind === "text"
            width: parent.width
            height: Math.max(0, root.height - y - Theme.padding.large * 2)
            radius: Theme.rounding.small
            color: Theme.colors.m3surfaceContainerLow
            clip: true
            Flickable {
                anchors { fill: parent; margins: Theme.padding.normal }
                contentHeight: body.implicitHeight
                boundsBehavior: Flickable.StopAtBounds
                Text {
                    id: body
                    width: parent.width
                    text: root.binary ? I18n.tr("Tệp nhị phân, không xem trước được") : root.text
                    textFormat: Text.PlainText
                    wrapMode: Text.WrapAnywhere
                    font.family: Theme.monoFamily
                    font.pixelSize: Theme.fontSize.small
                    color: root.binary ? Theme.colors.m3onSurfaceVariant : Theme.colors.m3onSurface
                }
            }
        }
    }
    StyledText {
        anchors.centerIn: parent
        visible: root.entry === null
        text: I18n.tr("Chọn một tệp để xem trước")
        color: Theme.colors.m3onSurfaceVariant
    }
}
