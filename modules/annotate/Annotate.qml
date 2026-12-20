import QtQuick
import QtQuick.Controls as QQC
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components
import "../../lib/annotate.js" as A
import "../../lib/proc.js" as Proc

// 6.134.1: annotate a screenshot (services/Screenshot.qml annotate(path)). The image fitted to the screen,
// shapes kept in its own pixels (lib/annotate.js); the saved / copied PNG is full size. Esc closes,
// Ctrl+Z / Ctrl+Shift+Z undo / redo, Ctrl+S saves next to the original, Ctrl+C copies.
// 6.134.2: blur (pixelate a region) and crop (only the framed part is saved / copied).
PanelWindow {
    id: win

    readonly property string file: Screenshot.annotateFile
    readonly property bool open: file !== ""
    property string tool: "arrow"
    property string ink: A.COLORS[0]
    property int widthIdx: 1
    readonly property var style: A.styleFor(win.ink, win.widthIdx, win.fitR.scale)
    property var hist: A.history()
    property var drawing: null
    property var textAt: null            // the image point a text is being typed at
    readonly property var fitR: A.fit(img.sourceSize.width, img.sourceSize.height, area.width, area.height)
    readonly property real imgW: img.sourceSize.width
    readonly property real imgH: img.sourceSize.height
    // the part kept (the crop being dragged shows at once)
    readonly property var cropR: A.cropOf(drawing?.kind === "crop" ? A.add(hist, A.finish(drawing)) : hist, imgW, imgH)
    readonly property bool cropped: A.isCropped(cropR, imgW, imgH)

    visible: open
    // (the screen latched while shown, taken again once hidden: a PanelWindow whose screen changes while
    // shown breaks Qt 6.12's rule — a segfault, audit 11 R3#6; as modules/osd/Osd.qml)
    readonly property string followOutput: Niri.focusedOutput ?? ""
    property string pinnedOutput: followOutput
    onFollowOutputChanged: if (!visible) pinnedOutput = followOutput
    onVisibleChanged: if (!visible) pinnedOutput = followOutput
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || followOutput)) ?? Quickshell.screens[0]
    color: Qt.rgba(0, 0, 0, 0.82)
    WlrLayershell.namespace: "sell-annotate"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { top: true; bottom: true; left: true; right: true }
    onOpenChanged: { hist = A.history(); drawing = null; textAt = null; if (open) keys.forceActiveFocus(); }

    function close(): void { Screenshot.annotateFile = ""; }
    function commitText(): void {
        if (win.textAt) win.hist = A.add(win.hist, A.textShape(win.textAt, textBox.text, win.style));
        win.textAt = null;
        textBox.text = "";
        keys.forceActiveFocus();
    }
    // save: a free name next to the original, then the full-size picture; copy: a runtime file to wl-copy
    function save(): void { if (!namer.running) { namer.command = ["sh", "-c", A.FREE_SH, "sh", A.outName(win.file)]; namer.running = true; } }
    function copy(): void {
        const tmp = Paths.runtimeDir + "/" + Paths.appName + "-annotate.png";
        win.grab(tmp, () => {
            Quickshell.execDetached(["sh", "-c", 'wl-copy -t image/png < "$1"', "sh", tmp]);
            Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Đã chép ảnh chú thích"), "", { icon: "edit" }));
        });
    }
    // the full-size picture; cropped: that grab loaded into an off-screen Image clipped to the crop,
    // grabbed again (nothing on screen moves)
    function grab(path: string, then: var): void {
        win.commitText();
        const c = A.cropOf(win.hist, win.imgW, win.imgH);
        canvas.grabToImage(r => {
            if (!A.isCropped(c, win.imgW, win.imgH)) { if (r.saveToFile(path)) then(); return; }
            cut.job = { path, then, size: Qt.size(c.w, c.h), keep: r };
            cut.sourceClipRect = Qt.rect(c.x, c.y, c.w, c.h);
            cut.source = r.url;
            cut.check();
        }, Qt.size(win.imgW, win.imgH));
    }
    Image {
        id: cut
        property var job: null
        x: -100000
        cache: false
        // full size: the crop of the saved picture, at its own resolution
        function check(): void {
            if (!job || status !== Image.Ready) return;
            const j = job; job = null;
            cut.grabToImage(r => { if (r.saveToFile(j.path)) j.then(); cut.source = ""; }, j.size);
        }
        onStatusChanged: check()
    }
    Process {
        id: namer
        stdout: StdioCollector {
            onStreamFinished: {
                const out = text;
                if (!out) return;
                win.grab(out, () => Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Đã lưu ảnh chú thích"), out, { icon: "edit" })));
            }
        }
    }

    Item {
        id: keys
        anchors.fill: parent
        focus: win.open
        Keys.onPressed: e => {
            const ctrl = e.modifiers & Qt.ControlModifier, shift = e.modifiers & Qt.ShiftModifier;
            if (e.key === Qt.Key_Escape) win.close();
            else if (ctrl && (e.key === Qt.Key_Y || (e.key === Qt.Key_Z && shift))) win.hist = A.redo(win.hist);
            else if (ctrl && e.key === Qt.Key_Z) win.hist = A.undo(win.hist);
            else if (ctrl && e.key === Qt.Key_S) win.save();
            else if (ctrl && e.key === Qt.Key_C) win.copy();
            else return;
            e.accepted = true;
        }
    }

    // where the image goes: the screen above the toolbar
    Item {
        id: area
        anchors { fill: parent; margins: Theme.spacing.large; bottomMargin: bar.height + Theme.spacing.large * 2 }
    }
    // the picture at its own size, shown scaled: what is grabbed for saving
    Item {
        id: canvas
        x: area.x + win.fitR.x
        y: area.y + win.fitR.y
        width: img.sourceSize.width
        height: img.sourceSize.height
        scale: win.fitR.scale
        transformOrigin: Item.TopLeft
        Image {
            id: img
            source: win.open ? "file://" + win.file : ""
            cache: false
            // full size: the annotated picture is saved at the screenshot's own resolution
        }
        Repeater { model: win.hist.shapes; ShapeView { required property var modelData; shape: modelData; src: img; imgW: win.imgW; imgH: win.imgH } }
        ShapeView { shape: win.drawing ? A.finish(win.drawing) : null; src: img; imgW: win.imgW; imgH: win.imgH }
    }
    // the crop: the rest dimmed, the frame outlined (on screen only: not part of what is grabbed)
    Item {
        id: cropView
        visible: win.cropped
        readonly property real k: win.fitR.scale
        x: canvas.x; y: canvas.y; width: win.fitR.w; height: win.fitR.h
        readonly property real fx: win.cropR.x * k
        readonly property real fy: win.cropR.y * k
        readonly property real fw: win.cropR.w * k
        readonly property real fh: win.cropR.h * k
        Rectangle { color: Qt.rgba(0, 0, 0, 0.6); x: 0; y: 0; width: parent.width; height: parent.fy }
        Rectangle { color: Qt.rgba(0, 0, 0, 0.6); x: 0; y: parent.fy + parent.fh; width: parent.width; height: parent.height - y }
        Rectangle { color: Qt.rgba(0, 0, 0, 0.6); x: 0; y: parent.fy; width: parent.fx; height: parent.fh }
        Rectangle { color: Qt.rgba(0, 0, 0, 0.6); x: parent.fx + parent.fw; y: parent.fy; width: parent.width - x; height: parent.fh }
        Rectangle { x: parent.fx; y: parent.fy; width: parent.fw; height: parent.fh; color: "transparent"; border.width: 2; border.color: "white" }
    }
    MouseArea {
        x: canvas.x; y: canvas.y
        width: win.fitR.w; height: win.fitR.h
        cursorShape: win.tool === "text" ? Qt.IBeamCursor : Qt.CrossCursor
        function at(m: var): var { return A.toImage({ x: 0, y: 0, scale: win.fitR.scale }, { x: m.x, y: m.y }); }
        onPressed: m => {
            if (win.textAt) win.commitText();
            if (win.tool === "text") { win.textAt = at(m); Qt.callLater(() => textBox.forceActiveFocus()); return; }
            win.drawing = A.begin(win.tool, at(m), win.style);
        }
        onPositionChanged: m => { if (win.drawing) win.drawing = A.drag(win.drawing, at(m)); }
        onReleased: { if (win.drawing) { win.hist = A.add(win.hist, A.finish(win.drawing)); win.drawing = null; } }
    }
    // the text being typed, where it will stand
    QQC.TextField {
        id: textBox
        visible: !!win.textAt
        x: canvas.x + (win.textAt?.x ?? 0) * win.fitR.scale
        y: canvas.y + (win.textAt?.y ?? 0) * win.fitR.scale - height / 2
        width: Math.max(160, contentWidth + 24)
        color: win.ink
        font.pixelSize: Math.max(12, A.textSize(A.WIDTHS[win.widthIdx]))
        font.weight: Font.Bold
        placeholderText: I18n.tr("Gõ chữ, Enter để đặt")
        background: Rectangle { color: Qt.rgba(0, 0, 0, 0.35); radius: Theme.rounding.small; border.width: 1; border.color: win.ink }
        Keys.onReturnPressed: win.commitText()
        Keys.onEnterPressed: win.commitText()
        Keys.onEscapePressed: { win.textAt = null; text = ""; keys.forceActiveFocus(); }
    }

    // the toolbar, bottom centre
    Rectangle {
        id: bar
        anchors { horizontalCenter: parent.horizontalCenter; bottom: parent.bottom; bottomMargin: Theme.spacing.large }
        width: tools.implicitWidth + Theme.padding.large * 2
        height: tools.implicitHeight + Theme.padding.normal * 2
        radius: height / 2
        color: Theme.colors.m3surfaceContainer
        Row {
            id: tools
            anchors.centerIn: parent
            spacing: Theme.spacing.small
            Repeater {
                model: [{ id: "arrow", icon: "arrow_outward", tip: I18n.tr("Mũi tên") }, { id: "box", icon: "crop_square", tip: I18n.tr("Hộp") },
                        { id: "pen", icon: "draw", tip: I18n.tr("Bút") }, { id: "text", icon: "title", tip: I18n.tr("Chữ") },
                        { id: "blur", icon: "blur_on", tip: I18n.tr("Làm mờ (pixel hoá)") }, { id: "crop", icon: "crop", tip: I18n.tr("Cắt: chỉ lưu phần trong khung") }]
                IconButton {
                    required property var modelData
                    icon: modelData.icon; tooltip: modelData.tip
                    type: win.tool === modelData.id ? "filled" : "text"
                    onClicked: win.tool = modelData.id
                }
            }
            Rectangle { width: 1; height: 28; anchors.verticalCenter: parent.verticalCenter; color: Theme.colors.m3outlineVariant }
            Repeater {
                model: A.COLORS
                Rectangle {
                    required property string modelData
                    anchors.verticalCenter: parent.verticalCenter
                    width: 24; height: 24; radius: 12
                    color: modelData
                    border.width: win.ink === modelData ? 3 : 1
                    border.color: win.ink === modelData ? Theme.colors.m3primary : Theme.colors.m3outline
                    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: win.ink = parent.modelData }
                }
            }
            Rectangle { width: 1; height: 28; anchors.verticalCenter: parent.verticalCenter; color: Theme.colors.m3outlineVariant }
            Repeater {
                model: A.WIDTHS.length
                Item {
                    required property int index
                    anchors.verticalCenter: parent.verticalCenter
                    width: 28; height: 28
                    Rectangle { anchors.fill: parent; radius: 14; color: win.widthIdx === parent.index ? Theme.colors.m3secondaryContainer : "transparent" }
                    Rectangle { anchors.centerIn: parent; width: 18; height: 2 + parent.index * 3; radius: height / 2; color: Theme.colors.m3onSurface }
                    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: win.widthIdx = parent.index }
                }
            }
            Rectangle { width: 1; height: 28; anchors.verticalCenter: parent.verticalCenter; color: Theme.colors.m3outlineVariant }
            IconButton { icon: "undo"; tooltip: I18n.tr("Hoàn tác (Ctrl+Z)"); disabled: !A.canUndo(win.hist); onClicked: win.hist = A.undo(win.hist) }
            IconButton { icon: "redo"; tooltip: I18n.tr("Làm lại (Ctrl+Shift+Z)"); disabled: !A.canRedo(win.hist); onClicked: win.hist = A.redo(win.hist) }
            IconButton { icon: "content_copy"; tooltip: I18n.tr("Chép ảnh (Ctrl+C)"); onClicked: win.copy() }
            IconButton { icon: "save"; type: "filled"; tooltip: I18n.tr("Lưu cạnh ảnh gốc (Ctrl+S)"); onClicked: win.save() }
            IconButton { icon: "close"; tooltip: I18n.tr("Đóng (Esc)"); onClicked: win.close() }
        }
    }
}
