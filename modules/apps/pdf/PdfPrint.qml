import QtQuick
import QtQuick.Layouts
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../files"
import "../../../lib/pdf.js" as P
import "../../../lib/proc.js" as Proc

PdfCard {
    id: root

    property int count: 0
    property string doc: ""
    property var printers: []
    property string printer: ""
    property int copies: 1
    property bool looked: false
    readonly property var range: P.pageRange(pagesField.text, count)
    signal sent(string printer, string range, int copies)

    function begin(path: string): void {
        doc = path;
        looked = false;
        copies = 1;
        pagesField.text = "";
        open = true;
        finder.rerun();
        pagesField.input.forceActiveFocus();
    }

    title: I18n.tr("In…")
    accept: I18n.tr("In")
    ready: printers.length > 0 && range !== null
    onAccepted: if (ready) { open = false; sent(printer, range, copies); }

    RerunProcess {
        id: finder
        command: Proc.run(["lpstat", "-e"])
        stdout: StdioCollector {
            onStreamFinished: {
                root.looked = true;
                root.printers = text.split("\n").filter(l => /^[^\s-]\S*$/.test(l));
                if (root.printers.indexOf(root.printer) < 0) root.printer = root.printers[0] ?? "";
            }
        }
    }
    StyledText { width: parent.width; visible: root.looked && root.printers.length === 0; text: I18n.tr("Chưa có máy in nào. Thêm máy in trong Cài đặt rồi thử lại."); wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant }
    ColumnLayout {
        width: parent.width
        spacing: 0
        Repeater {
            model: root.printers.slice(0, 8)
            MenuRow { required property string modelData; label: modelData; check: modelData === root.printer ? 1 : 0; radio: true; onActivated: root.printer = modelData }
        }
    }
    DialogField { id: pagesField; width: parent.width; hint: I18n.tr("Trang cần in, ví dụ 1-3, 7. Để trống là in hết"); bad: root.range === null; onAccepted: root.accepted(); onEscaped: root.closed() }
    Row {
        spacing: Theme.spacing.small
        StyledText { height: minus.height; text: I18n.tr("Số bản"); verticalAlignment: Text.AlignVCenter }
        IconButton { id: minus; icon: "remove"; tooltip: ""; disabled: root.copies <= 1; onClicked: root.copies = Math.max(1, root.copies - 1) }
        StyledText { width: 28; height: minus.height; text: root.copies; horizontalAlignment: Text.AlignHCenter; verticalAlignment: Text.AlignVCenter }
        IconButton { icon: "add"; tooltip: ""; disabled: root.copies >= 99; onClicked: root.copies = Math.min(99, root.copies + 1) }
    }
}
