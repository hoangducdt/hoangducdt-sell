import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/localsend.js" as LS
import "../../../lib/filebrowser.js" as FB

Item {
    id: root
    FocusFence {}

    property var clash: null
    property var thumbs: ({})
    property string home: ""
    property bool all: false
    property bool onlyNewer: false
    property string keep: ""
    readonly property bool short: !!clash && clash.ev === "short"
    readonly property bool sides: !!clash && !short && !clash.folder && clash.replace
    readonly property bool merges: !!clash && !short && clash.folder && clash.replace
    readonly property string main: short ? "stop" : !sides && !merges ? "both" : merges || keep !== "new" ? "skip" : overwrite
    readonly property string overwrite: all && onlyNewer ? "newer" : "replace"
    readonly property string overwriteText: merges ? I18n.tr("Gộp") : overwrite === "newer" ? I18n.tr("Thay nếu mới hơn") : I18n.tr("Thay bằng bản mới")
    readonly property string mainText: main === "skip" ? (keep === "old" ? I18n.tr("Giữ bản đang có") : I18n.tr("Bỏ qua")) : main === "both" ? I18n.tr("Giữ cả hai") : overwriteText
    readonly property string place: {
        if (!clash || short) return "";
        const at = FB.title(FB.parent(clash.to), home);
        return at.kind === "home" ? I18n.tr("Thư mục nhà") : at.kind === "root" ? I18n.tr("Máy tính này") : at.name;
    }
    signal answered(string how, bool all)
    signal wantThumbs(var entries)
    signal done()

    visible: clash !== null
    anchors.fill: parent
    z: 50
    onClashChanged: if (clash) { all = false; onlyNewer = false; keep = ""; forceActiveFocus(); if (clash.ev !== "short" && !clash.folder && clash.replace) wantThumbs([{ p: clash.from, m: clash.newMime }, { p: clash.to, m: clash.oldMime }]); } else done()
    Keys.onPressed: e => {
        if (e.key === Qt.Key_Tab || e.key === Qt.Key_Backtab) { e.accepted = false; return; }
        e.accepted = true;
        if (e.isAutoRepeat) return;
        if (e.key === Qt.Key_Escape) answered("stop", false);
        else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) answered(main, all);
        else if (sides && (e.key === Qt.Key_Left || e.key === Qt.Key_Right)) pick(e.key === Qt.Key_Left ? "new" : "old");
    }

    function pick(side: string): void { keep = side; }
    function thumbOf(p: string): string { return String(thumbs[p] ?? ""); }

    Rectangle { anchors.fill: parent; color: Theme.colors.m3scrim; opacity: 0.5 }
    MouseArea { anchors.fill: parent }
    StyledRect {
        anchors.centerIn: parent
        width: Math.min(root.short ? 460 : 640, parent.width - Theme.spacing.large * 2)
        height: body.implicitHeight + 44
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainerHigh
        border.width: 1
        border.color: Theme.colors.m3outlineVariant
        Column {
            id: body
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: 22 }
            spacing: Theme.spacing.normal
            Column {
                width: parent.width
                spacing: 4
                StyledText {
                    width: parent.width
                    text: !root.clash ? "" : root.short ? I18n.tr("Không đủ chỗ trống") : root.sides ? I18n.tr("Giữ bản nào của “%1”?").arg(root.clash.name) : root.merges ? I18n.tr("Gộp vào thư mục “%1”?").arg(root.clash.name) : I18n.tr("Trùng tên với “%1”").arg(root.clash.name)
                    size: "larger"
                    font.weight: Font.Bold
                    elide: Text.ElideMiddle
                    marquee: false
                }
                StyledText {
                    width: parent.width
                    text: !root.clash ? "" : root.short ? I18n.tr("Cần %1, nơi đến còn trống %2. Chép tiếp thì có thể hết chỗ giữa chừng.").arg(LS.sizeText(root.clash.need)).arg(LS.sizeText(root.clash.free))
                        : root.sides ? I18n.tr("%1 đã có tệp cùng tên.").arg(root.place) : root.merges ? I18n.tr("%1 đã có thư mục cùng tên.").arg(root.place) : I18n.tr("%1 đã có một mục khác loại cùng tên, không thay được.").arg(root.place)
                    wrapMode: Text.Wrap
                    marquee: false
                    color: Theme.colors.m3onSurfaceVariant
                }
            }
            Row {
                id: panes
                visible: root.sides
                width: parent.width
                spacing: Theme.spacing.normal
                readonly property real each: (width - spacing) / 2
                readonly property real tall: Math.max(newSide.implicitHeight, oldSide.implicitHeight)
                ClashPane {
                    id: newSide
                    width: panes.each
                    height: panes.tall
                    title: I18n.tr("Bản mới chép")
                    entry: root.sides ? ({ p: root.clash.from, m: root.clash.newMime }) : ({})
                    thumb: root.sides ? root.thumbOf(root.clash.from) : ""
                    sizeText: root.sides ? LS.sizeText(root.clash.newSize) : ""
                    note: root.sides && root.clash.newSize > root.clash.oldSize ? I18n.tr("lớn hơn") : ""
                    when: root.sides ? Qt.formatDateTime(new Date(root.clash.newTime), "dd/MM/yyyy HH:mm") : ""
                    newer: root.sides && root.clash.newTime - root.clash.oldTime > 2000
                    chosen: root.keep === "new"
                    onPicked: root.pick("new")
                    onConfirmed: { root.pick("new"); root.answered(root.main, root.all); }
                }
                ClashPane {
                    id: oldSide
                    width: panes.each
                    height: panes.tall
                    title: I18n.tr("Bản đang có")
                    entry: root.sides ? ({ p: root.clash.to, m: root.clash.oldMime }) : ({})
                    thumb: root.sides ? root.thumbOf(root.clash.to) : ""
                    sizeText: root.sides ? LS.sizeText(root.clash.oldSize) : ""
                    note: root.sides && root.clash.oldSize > root.clash.newSize ? I18n.tr("lớn hơn") : ""
                    when: root.sides ? Qt.formatDateTime(new Date(root.clash.oldTime), "dd/MM/yyyy HH:mm") : ""
                    newer: root.sides && root.clash.oldTime - root.clash.newTime > 2000
                    chosen: root.keep === "old"
                    onPicked: root.pick("old")
                    onConfirmed: { root.pick("old"); root.answered("skip", root.all); }
                }
            }
            Column {
                visible: !root.short
                spacing: 2
                ClashTick { text: I18n.tr("Làm vậy với mọi mục trùng còn lại"); on: root.all; onToggled: root.all = !root.all }
                ClashTick { visible: root.all && (root.merges || (root.sides && root.keep !== "old")); text: I18n.tr("Chỉ thay khi bản mới chép mới hơn"); on: root.onlyNewer; onToggled: root.onlyNewer = !root.onlyNewer }
            }
            Item {
                width: parent.width
                height: choices.height
                JobButton { anchors.top: parent.top; text: I18n.tr("Dừng"); tone: "danger"; onClicked: root.answered("stop", false) }
                Flow {
                    id: choices
                    x: 100
                    width: parent.width - x
                    spacing: Theme.spacing.small
                    layoutDirection: Qt.RightToLeft
                    JobButton { visible: !root.short; text: root.mainText; tone: "main"; onClicked: root.answered(root.main, root.all) }
                    JobButton { visible: root.merges || (root.sides && root.keep === ""); text: root.overwriteText; onClicked: root.answered(root.overwrite, root.all) }
                    JobButton { visible: root.short; text: I18n.tr("Vẫn chép"); onClicked: root.answered("go", false) }
                    JobButton { visible: !root.short && root.main !== "both"; text: I18n.tr("Giữ cả hai"); onClicked: root.answered("both", root.all) }
                    JobButton { visible: !root.short && root.main !== "skip"; text: I18n.tr("Bỏ qua"); onClicked: root.answered("skip", root.all) }
                }
            }
        }
    }
}
