import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../view"
import "../../../lib/filebrowser.js" as FB
import "../../../lib/fileops.js" as O
import "../../../lib/filearchive.js" as A
import "../../../lib/wallpaper.js" as W
import "../../../lib/mimeapps.js" as M
import "../../../lib/viewer.js" as V
import "../../../lib/clipboard.js" as C

Item {
    id: root

    property var entry: null
    property point at: Qt.point(0, 0)
    property bool choosing: false
    property var handlers: []
    property var pins: []
    property var group: []
    readonly property var items: entry ? FB.menuItems(entry, pins, W.kind).concat(O.rotateCommands(entry).map(c => c.key)).concat(O.cloudItems(group)).concat(A.items(group)).concat(FB.writeItems(entry)) : []
    readonly property var labels: ({ open: I18n.tr("Mở"), tab: I18n.tr("Mở trong tab mới"), with: I18n.tr("Mở bằng ứng dụng khác"), copy: I18n.tr("Chép đường dẫn"), pin: I18n.tr("Ghim vào thanh bên"), unpin: I18n.tr("Bỏ ghim khỏi thanh bên"), wallpaper: I18n.tr("Đặt làm hình nền"), cut: I18n.tr("Cắt"), copyItem: I18n.tr("Chép"), rename: I18n.tr("Đổi tên"), trash: I18n.tr("Xoá"), share: I18n.tr("Chia sẻ…"), rotateLeft: I18n.tr("Xoay trái"), rotateRight: I18n.tr("Xoay phải"), keep: I18n.tr("Luôn giữ trên máy"), unkeep: I18n.tr("Thôi luôn giữ trên máy"), free: I18n.tr("Giải phóng dung lượng"), linkView: I18n.tr("Chép liên kết chỉ xem"), linkEdit: I18n.tr("Chép liên kết có thể sửa"), web: I18n.tr("Xem trực tuyến"), browseArchive: I18n.tr("Xem gói nén…"), extractHere: I18n.tr("Giải nén ở đây"), extractTo: I18n.tr("Giải nén vào…"), pack: I18n.tr("Nén…") })
    readonly property var icons: ({ open: "open_in_new", tab: "tab", with: "apps", copy: "content_copy", pin: "keep", unpin: "keep_off", wallpaper: "wallpaper", cut: "content_cut", copyItem: "file_copy", rename: "drive_file_rename_outline", trash: "delete", share: "share", rotateLeft: "rotate_left", rotateRight: "rotate_right", keep: "cloud_done", unkeep: "cloud_off", free: "cloud_upload", linkView: "link", linkEdit: "edit_note", web: "public", browseArchive: "folder_zip", extractHere: "unarchive", extractTo: "drive_file_move", pack: "archive" })
    signal opened(var entry, bool newTab)
    signal pinning(string path)
    signal commanding(string key, var entry)
    signal closed()

    function show(e: var, p: point): void {
        entry = e;
        at = p;
        choosing = false;
        handlers = [];
        visible = true;
        forceActiveFocus();
    }
    function hide(): void { visible = false; entry = null; closed(); }
    function pick(key: string): void {
        const e = entry;
        if (key === "with") {
            choosing = true;
            finder.command = FB.handlersArgv(M.HANDLERS_SH, e.m);
            finder.running = true;
            return;
        }
        hide();
        if (key === "open" || key === "tab") opened(e, key === "tab");
        else if (key === "pin" || key === "unpin") pinning(e.p);
        else if (key === "wallpaper" || key === "rotateLeft" || key === "rotateRight" || FB.writeItems(e).indexOf(key) >= 0 || O.cloudItems(group).indexOf(key) >= 0 || A.items(group).indexOf(key) >= 0) commanding(key, e);
        else if (key === "copy") {
            const c = C.copyTextCmd(FB.realPath(e.p));
            Quickshell.execDetached({ command: c.command, environment: c.environment });
        }
    }

    visible: false
    anchors.fill: parent
    Keys.onEscapePressed: hide()

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.AllButtons
        onPressed: root.hide()
    }
    Process {
        id: finder
        stdout: StdioCollector { onStreamFinished: root.handlers = M.parseHandlers(text) }
    }
    StyledRect {
        id: box
        visible: !root.choosing
        x: Math.min(root.at.x, root.width - width - Theme.spacing.small)
        y: Math.min(root.at.y, root.height - height - Theme.spacing.small)
        width: 240
        height: col.implicitHeight + Theme.padding.small * 2
        radius: Theme.rounding.normal
        color: Theme.colors.m3surfaceContainerHigh
        MouseArea { anchors.fill: parent }
        ColumnLayout {
            id: col
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.small }
            spacing: 0
            Repeater {
                model: root.items
                MenuRow {
                    required property string modelData
                    icon: root.icons[modelData]
                    label: root.labels[modelData]
                    onActivated: root.pick(modelData)
                }
            }
        }
    }
    OpenWithList {
        visible: root.choosing && !finder.running
        x: Math.min(root.at.x, root.width - width - Theme.spacing.small)
        y: Math.max(Theme.spacing.small, Math.min(root.at.y, root.height - height - Theme.spacing.small))
        handlers: root.handlers
        self: "dev.hoangducdt.sell.files"
        onPicked: id => {
            const a = V.launchArgv(id, FB.realPath(root.entry.p), I18n.tr("Không mở được bằng ứng dụng này"));
            root.hide();
            if (a) Quickshell.execDetached(FB.unpicked(a));
        }
        MouseArea { anchors.fill: parent; z: -1 }
    }
}
