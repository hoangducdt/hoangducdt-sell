import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components
import "../../lib/ocrtr.js" as O

// 6.113.2: the frozen screen with the translation laid over each line read (services/OcrTranslate.qml).
// Drag to choose a region, click / Enter for the whole screen; C copies the translation, Esc closes.
// 6.113.3: Ctrl+click (or middle-click) a word → its Wiktionary meanings in a card by it, + an Anki note.
PanelWindow {
    id: win

    readonly property bool open: OcrTranslate.image !== ""
    readonly property real scale: shot.sourceSize.width > 0 ? shot.sourceSize.width / width : 1
    property var sel: null               // { x, y, w, h } while / after dragging (logical px)

    visible: open
    screen: Quickshell.screens.find(s => s.name === OcrTranslate.screenName) ?? Quickshell.screens[0]
    color: "black"
    WlrLayershell.namespace: "sell-ocrtranslate"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { top: true; bottom: true; left: true; right: true }
    onOpenChanged: sel = null

    function copyAll(): void {
        const t = OcrTranslate.shown.map(l => l.tr).filter(x => x).join("\n");
        if (t) Clipboard.copyText(t);
    }

    Item {
        anchors.fill: parent
        focus: win.open
        Keys.onPressed: e => {
            if (e.key === Qt.Key_Escape) { if (OcrTranslate.picked) OcrTranslate.picked = null; else OcrTranslate.close(); e.accepted = true; }
            else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) { win.sel = null; OcrTranslate.translate(null); e.accepted = true; }
            else if (e.key === Qt.Key_C) { win.copyAll(); e.accepted = true; }
        }
    }

    Image {
        id: shot
        anchors.fill: parent
        source: win.open ? "file://" + OcrTranslate.image : ""
        cache: false
        // full size: the screen frozen at its own resolution, shown 1:1 under the translation
    }
    Rectangle { anchors.fill: parent; color: "black"; opacity: 0.25 }

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton
        cursorShape: Qt.CrossCursor
        property point from
        property bool lookup: false
        onPressed: m => {
            lookup = m.button === Qt.MiddleButton || (m.button === Qt.LeftButton && (m.modifiers & Qt.ControlModifier));
            if (lookup) return;
            OcrTranslate.picked = null;
            if (m.button === Qt.LeftButton) { from = Qt.point(m.x, m.y); win.sel = { x: m.x, y: m.y, w: 0, h: 0 }; }
        }
        onPositionChanged: m => { if (pressed && !lookup && win.sel) win.sel = { x: from.x, y: from.y, w: m.x - from.x, h: m.y - from.y }; }
        onReleased: m => {
            if (m.button === Qt.RightButton) { OcrTranslate.close(); return; }
            if (lookup) { OcrTranslate.pick(m.x * win.scale, m.y * win.scale); return; }
            const r = O.scaleRect(win.sel, win.scale);
            if (!r) win.sel = null;
            OcrTranslate.translate(r);
        }
    }

    // the selection
    Rectangle {
        visible: !!win.sel && Math.abs(win.sel.w) > 3
        x: win.sel ? Math.min(win.sel.x, win.sel.x + win.sel.w) : 0
        y: win.sel ? Math.min(win.sel.y, win.sel.y + win.sel.h) : 0
        width: win.sel ? Math.abs(win.sel.w) : 0
        height: win.sel ? Math.abs(win.sel.h) : 0
        color: "transparent"
        border.color: Theme.colors.m3primary
        border.width: 2
    }

    // the translation over each line (its own box, the text shrunk to fit)
    Repeater {
        model: OcrTranslate.shown
        Rectangle {
            required property var modelData
            x: modelData.x / win.scale - 2
            y: modelData.y / win.scale - 1
            width: modelData.w / win.scale + 4
            height: modelData.h / win.scale + 2
            radius: 3
            color: Theme.colors.m3surfaceContainerHigh
            border.color: Theme.colors.m3outlineVariant
            border.width: 1
            Text {
                anchors.fill: parent
                anchors.leftMargin: 2; anchors.rightMargin: 2
                text: modelData.tr || (OcrTranslate.state === "translating" ? "…" : modelData.text)
                textFormat: Text.PlainText
                color: modelData.tr ? Theme.colors.m3onSurface : Theme.colors.m3outline
                font.family: Theme.fontFamily
                font.pixelSize: Math.max(9, height * 0.8)
                fontSizeMode: Text.Fit
                minimumPixelSize: 7
                verticalAlignment: Text.AlignVCenter
                wrapMode: Text.WordWrap
                elide: Text.ElideRight
            }
        }
    }

    // what is happening, and the keys
    Rectangle {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.top: parent.top
        anchors.topMargin: 64          // (below the bar in the frozen picture)
        width: hint.implicitWidth + 32
        height: hint.implicitHeight + 16
        radius: height / 2
        color: Theme.colors.m3surfaceContainer
        border.color: OcrTranslate.state === "error" ? Theme.colors.m3error : Theme.colors.m3outlineVariant
        StyledText {
            id: hint
            anchors.centerIn: parent
            text: {
                const s = OcrTranslate.state;
                if (s === "reading") return I18n.tr("Đang đọc chữ… (kéo chọn vùng cần dịch)");
                if (s === "translating") return I18n.tr("Đang dịch %1 dòng sang %2…").arg(OcrTranslate.shown.length).arg(OcrTranslate.to);
                if (s === "done") return I18n.tr("Đã dịch %1 dòng · C: chép bản dịch · kéo chọn vùng khác · Esc: đóng").arg(OcrTranslate.shown.length);
                if (s === "error") return OcrTranslate.error + "  ·  Esc";
                return I18n.tr("Kéo chọn vùng cần dịch · Enter: cả màn hình · Ctrl+bấm một từ: tra nghĩa · Esc: đóng");
            }
        }
    }

    // 6.113.3: the word's meanings, under it (above when there is no room), inside the screen
    Rectangle {
        id: card
        readonly property var p: OcrTranslate.picked
        readonly property var defs: Dict.shown === (p?.text ?? "") && Dict.state === "ok"
            ? Dict.groups.reduce((a, g) => a.concat(g.defs.map(d => (g.pos ? g.pos + ": " : "") + d.text)), []).slice(0, 4) : []
        visible: !!p
        width: Math.min(420, win.width - 32)
        height: cardCol.implicitHeight + 24
        x: p ? Math.max(16, Math.min(win.width - width - 16, p.x / win.scale)) : 0
        y: !p ? 0 : (p.y + p.h) / win.scale + 8 + height < win.height - 16 ? (p.y + p.h) / win.scale + 8 : Math.max(16, p.y / win.scale - height - 8)
        radius: Theme.rounding.normal
        color: Theme.colors.m3surfaceContainer
        border.color: Theme.colors.m3outlineVariant
        MouseArea { anchors.fill: parent }   // (a click on the card is not a click on the screen)
        Column {
            id: cardCol
            x: 12; y: 12
            width: parent.width - 24
            spacing: 6
            StyledText { text: card.p?.text ?? ""; font.weight: Font.Bold; size: "large"; width: parent.width; elide: Text.ElideRight }
            StyledText {
                width: parent.width; wrapMode: Text.Wrap; color: Theme.colors.m3outline
                visible: text !== ""
                text: Dict.shown !== (card.p?.text ?? "") || Dict.state === "busy" ? I18n.tr("Đang tra…")
                    : Dict.state === "error" ? I18n.tr("Không tra được (mất mạng?)") : Dict.state === "none" ? I18n.tr("Không có trong Wiktionary") : ""
            }
            Repeater {
                model: card.defs
                StyledText { required property string modelData; width: cardCol.width; wrapMode: Text.Wrap; text: "• " + modelData }
            }
            Row {
                spacing: 8
                Chip {
                    visible: card.defs.length > 0
                    icon: OcrTranslate.anki === "added" ? "check" : "style"
                    text: OcrTranslate.anki === "added" ? I18n.tr("Đã thêm vào Anki") : OcrTranslate.anki === "busy" ? I18n.tr("Đang thêm…") : I18n.tr("Thẻ Anki")
                    onClicked: OcrTranslate.addAnki(card.defs)
                }
                Chip { icon: "open_in_new"; text: I18n.tr("Mở Wiktionary"); onClicked: { Dict.openPage(card.p.text); OcrTranslate.close(); } }
            }
            StyledText {
                visible: OcrTranslate.anki !== "" && OcrTranslate.anki !== "busy" && OcrTranslate.anki !== "added"
                width: parent.width; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
                text: OcrTranslate.anki
            }
        }
    }
}
