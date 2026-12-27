import QtQuick
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../../lib/filebrowser.js" as FB
import "../../../lib/localsend.js" as LS

Item {
    id: root

    property var entry: null
    property var special: ({})
    property var kinds: ({})
    readonly property string kind: FB.previewKind(entry)
    property string text: ""
    property bool binary: false

    function dateOf(ms: real): string { return ms > 0 ? Qt.formatDateTime(new Date(ms), "dd/MM/yyyy HH:mm") : ""; }

    onEntryChanged: {
        text = "";
        binary = false;
        reader.running = false;
        if (FB.previewKind(entry) === "text") pause.restart();
    }

    Timer {
        id: pause
        interval: 120
        onTriggered: if (FB.previewKind(root.entry) === "text") { reader.command = FB.headArgv(FB.realPath(root.entry.p)); reader.running = true; }
    }
    Process {
        id: reader
        stdout: StdioCollector {
            onStreamFinished: {
                        const t = FB.previewText(text);
                root.binary = t === null;
                root.text = t ?? "";
            }
        }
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
                source: root.kind === "image" ? FB.uri(root.entry.p) : ""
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
            text: root.entry ? FB.shown(root.entry.n) : ""
            font.weight: Font.Medium
            wrapMode: Text.WrapAnywhere
            maximumLineCount: 3
            elide: Text.ElideRight
            marquee: false
        }
        Grid {
            columns: 2
            columnSpacing: Theme.spacing.normal
            rowSpacing: 2
            Repeater {
                model: root.entry ? [
                    [I18n.tr("Loại"), root.entry.d ? I18n.tr("Thư mục") : root.kinds[root.entry.m] || root.entry.m || "—"],
                    [I18n.tr("Kích thước"), root.entry.d ? "—" : LS.sizeText(root.entry.s)],
                    [I18n.tr("Ngày sửa"), root.dateOf(root.entry.t)]
                ].reduce((a, r) => a.concat(r), []) : []
                StyledText {
                    required property string modelData
                    required property int index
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
                    font.pixelSize: 12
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
