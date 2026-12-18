import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../lib/barcode.js" as B
import "../../lib/proc.js" as Proc

// QR code / barcode maker: pick a kind, type the content → zint draws it (the text goes on stdin)
// into the runtime folder; copy the image or save it to Pictures/QR. Black on white: what
// scanners read best.
ColumnLayout {
    id: root

    property string kind: "qr"
    property string content: ""
    readonly property string problem: B.check(kind, content)
    readonly property string out: Paths.runtimeDir + "/sell-code.png"
    property int rev: 0
    property bool ready: false
    property string err: ""
    property string saved: ""

    spacing: Theme.spacing.normal

    function focusInput(): void { field.forceActiveFocus(); }
    function show(text: string): void { kind = "qr"; field.text = text; }
    function render(): void {
        saved = "";
        if (problem) { ready = false; err = ""; return; }
        if (gen.running) { again = true; return; }
        gen.input = content;
        // (through sh: zint is optional — not installed, it exits 127 and says so, not silence: audit 10 R1#3)
        gen.command = Proc.run(B.argv(kind, out, "#000000", "#ffffff"));
        gen.running = true;
    }
    property bool again: false
    onKindChanged: debounce.restart()
    onContentChanged: debounce.restart()
    Timer { id: debounce; interval: 300; onTriggered: root.render() }

    Process {
        id: gen
        property string input: ""
        stdinEnabled: true
        onStarted: { write(input); input = ""; stdinEnabled = false; }
        stderr: StdioCollector { id: genErr }
        onExited: code => {
            stdinEnabled = true;
            root.ready = code === 0;
            root.err = code === 0 ? "" : code === 127 ? I18n.tr("Chưa cài zint — cài gói zint (nhóm Mã QR / mã vạch) để tạo mã")
                : (B.error(genErr.text) || "zint: " + code);
            if (code === 0) root.rev++;
            if (root.again) { root.again = false; root.render(); }
        }
    }
    Process {
        id: saver
        stdout: StdioCollector { onStreamFinished: root.saved = text.trim() }
    }

    Flow {
        Layout.fillWidth: true
        spacing: 4
        Repeater {
            model: B.KINDS
            Chip {
                required property var modelData
                text: modelData.label
                icon: modelData.icon
                selected: root.kind === modelData.id
                onClicked: root.kind = modelData.id
            }
        }
    }

    StyledRect {
        Layout.fillWidth: true
        implicitHeight: Math.max(44, field.implicitHeight + Theme.padding.normal * 2)
        radius: Theme.rounding.normal
        color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
        TextEdit {
            id: field
            anchors.fill: parent
            anchors.margins: Theme.padding.normal
            wrapMode: TextEdit.Wrap
            color: Theme.colors.m3onSurface
            font.family: Theme.fontFamily
            font.pixelSize: Theme.fontSize.normal
            selectByMouse: true
            onTextChanged: root.content = text
        }
        StyledText {
            visible: field.text === ""
            anchors.left: parent.left
            anchors.verticalCenter: parent.verticalCenter
            anchors.leftMargin: Theme.padding.normal
            text: root.kind === "ean13" ? I18n.tr("12 chữ số (số thứ 13 tự tính)") : I18n.tr("Văn bản, đường dẫn, WIFI:T:WPA;S:tên;P:mật khẩu;;")
            color: Theme.colors.m3outline
        }
    }

    StyledText {
        Layout.fillWidth: true
        visible: text !== ""
        wrapMode: Text.Wrap
        size: "small"
        color: root.problem === "empty" ? Theme.colors.m3onSurfaceVariant : Theme.colors.m3error
        text: root.err || ({ long: I18n.tr("Tối đa 2000 ký tự"), ean: I18n.tr("EAN-13 cần 12 hoặc 13 chữ số"),
                             latin1: I18n.tr("Code 128 không nhận chữ có dấu tiếng Việt: dùng QR") })[root.problem] || ""
    }

    // the code, on white (with a quiet zone) so it scans from the screen too
    Rectangle {
        Layout.alignment: Qt.AlignHCenter
        visible: root.ready && !root.problem
        implicitWidth: 260
        implicitHeight: B.kind(root.kind)?.twoD && root.kind !== "pdf417" ? 260 : 160
        radius: Theme.rounding.normal
        color: "white"
        Image {
            anchors.fill: parent
            anchors.margins: 16
            source: root.ready ? "file://" + root.out + "?" + root.rev : ""
            fillMode: Image.PreserveAspectFit
            smooth: false
            // full size: the code is drawn pixel for pixel (scaling it while decoding blurs it)
            cache: false
            asynchronous: true
        }
    }
    RowLayout {
        Layout.alignment: Qt.AlignHCenter
        visible: root.ready && !root.problem
        spacing: Theme.spacing.small
        Chip {
            text: I18n.tr("Copy ảnh"); icon: "content_copy"
            onClicked: Quickshell.execDetached(["sh", "-c", 'wl-copy --type image/png < "$1"', "sh", root.out])
        }
        Chip {
            text: I18n.tr("Lưu vào Ảnh/QR"); icon: "save"
            onClicked: {
                saver.command = ["sh", "-c", 'd="$(xdg-user-dir PICTURES 2>/dev/null || echo "$HOME/Pictures")/QR"; mkdir -p "$d" && cp -- "$1" "$d/$2" && printf "%s\\n" "$d/$2"',
                                 "sh", root.out, B.saveName(root.kind, new Date())];
                saver.running = true;
            }
        }
    }
    StyledText {
        Layout.alignment: Qt.AlignHCenter
        visible: root.saved !== ""
        text: I18n.tr("Đã lưu: ") + root.saved
        size: "small"; color: Theme.colors.m3primary; elide: Text.ElideMiddle
        Layout.maximumWidth: 420
    }
}
