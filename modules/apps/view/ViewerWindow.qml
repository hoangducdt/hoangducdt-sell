import QtQuick
import Quickshell
import Quickshell.Io
import Qt.labs.folderlistmodel
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../../lib/viewer.js" as V
import "../../../lib/opener.js" as Opener
import "../../../lib/mimeapps.js" as M

FloatingWindow {
    id: win

    readonly property var given: V.args(k => Quickshell.env(k))
    property var list: given.length > 1 ? given : []
    property string file: given[0] ?? ""
    readonly property bool wholeFolder: list.length === 0
    readonly property int count: wholeFolder ? folder.count : list.length
    readonly property int index: wholeFolder ? (folder.status === FolderListModel.Ready && folder.count > 0 ? folder.indexOf(V.uriOf(file)) : -1) : list.indexOf(file)
    property string note: ""
    property bool infoOn: false
    property bool pickerOn: false
    property var info: null
    property var handlers: []

    title: file ? V.nameOf(file) : I18n.tr("Trình xem ảnh")
    implicitWidth: 1100
    implicitHeight: 760
    minimumSize: Qt.size(420, 320)
    color: Theme.colors.m3surface

    function at(i: int): string { return wholeFolder ? folder.get(i, "filePath") : list[i]; }
    function go(delta: int): void {
        if (count < 1) return;
        const i = index < 0 ? (delta > 0 ? 0 : count - 1) : V.step(index, delta, count);
        file = at(i);
    }
    function jump(i: int): void { if (count > 0) file = at(i); }
    function look(): void { if (file) { probe.command = V.infoArgv(file); probe.rerun(); } }
    function say(text: string): void { note = text; noteTimer.restart(); }
    function quit(): void { visible = false; Qt.quit(); }
    function toShell(call: var, done: string): void { job.launch(V.shellArgv(Quickshell.shellDir, call), done, I18n.tr("Shell không trả lời")); }
    function copy(): void { if (file) job.launch(V.copyArgv(file), I18n.tr("Đã chép ảnh"), I18n.tr("Không chép được ảnh")); }
    function annotate(): void { if (file) toShell(["screenshot", "annotate", file], ""); }
    function wallpaper(): void { if (file) toShell(["wallpaper", "set", file], I18n.tr("Đã đặt làm hình nền")); }
    function openFolder(): void { if (file) Quickshell.execDetached(Opener.dirArgv(V.dirOf(file))); }
    function choose(): void {
        FilePicker.pick({ title: I18n.tr("Chọn ảnh"), start: file ? V.dirOf(file) + "/" : "", filters: [I18n.tr("Ảnh") + " | " + V.filters().join(" ")] }, p => {
            if (p) { win.list = []; win.file = p; }
        });
    }
    function trash(): void {
        if (!file || trasher.running) return;
        trasher.target = file;
        trasher.next = count > 1 ? at(V.step(index, index === count - 1 ? -1 : 1, count)) : "";
        trasher.command = V.trashArgv(file);
        trasher.running = true;
    }
    function openWith(): void {
        if (!file) return;
        pickerOn = !pickerOn;
        if (pickerOn && info) findHandlers();
    }
    function findHandlers(): void {
        if (!info) return;
        finder.command = ["sh", "-c", M.HANDLERS_SH, "sh", info.mime];
        finder.rerun();
    }
    onFileChanged: { info = null; handlers = []; pickerOn = false; look(); }
    Component.onCompleted: look()

    FolderListModel {
        id: folder
        folder: win.wholeFolder && win.file ? V.uriOf(V.dirOf(win.file)) : ""
        nameFilters: V.filters()
        caseSensitive: false
        sortCaseSensitive: false
        showDirs: false
        showHidden: V.nameOf(win.file).startsWith(".")
    }
    RerunProcess {
        id: probe
        stdout: StdioCollector { onStreamFinished: { win.info = V.parseInfo(text); if (win.pickerOn) win.findHandlers(); } }
    }
    RerunProcess {
        id: finder
        stdout: StdioCollector { onStreamFinished: win.handlers = M.parseHandlers(text) }
    }
    Process {
        id: trasher
        property string target: ""
        property string next: ""
        stderr: StdioCollector { id: trashErr }
        onExited: code => {
            if (code !== 0) { win.say(I18n.tr("Không bỏ được vào thùng rác") + ": " + trashErr.text.trim().split("\n").pop()); return; }
            if (!win.wholeFolder) win.list = win.list.filter(p => p !== target);
            win.file = V.afterTrash(win.file, target, next);
            win.say(I18n.tr("Đã bỏ vào thùng rác"));
        }
    }
    Process {
        id: job
        property string ok: ""
        property string bad: ""
        function launch(argv: var, done: string, failed: string): void {
            if (running) return;
            ok = done; bad = failed; command = argv; running = true;
        }
        onExited: code => { const t = code === 0 ? ok : bad; if (t) win.say(t); }
    }
    Timer { id: noteTimer; interval: 2600; onTriggered: win.note = "" }

    Item {
        id: keys
        anchors.fill: parent
        focus: true
        FocusKeeper {}
        Keys.onPressed: e => {
            const ctrl = e.modifiers & Qt.ControlModifier, shift = e.modifiers & Qt.ShiftModifier, k = e.key;
            if (k === Qt.Key_Escape) { if (win.pickerOn) win.pickerOn = false; else if (win.fullscreen) win.fullscreen = false; else win.quit(); }
            else if (k === Qt.Key_Q || (ctrl && k === Qt.Key_W)) win.quit();
            else if (ctrl && k === Qt.Key_C) win.copy();
            else if (ctrl && k === Qt.Key_O) win.choose();
            else if (k === Qt.Key_Right || k === Qt.Key_Space || k === Qt.Key_PageDown) win.go(1);
            else if (k === Qt.Key_Left || k === Qt.Key_Backspace || k === Qt.Key_PageUp) win.go(-1);
            else if (k === Qt.Key_Home) win.jump(0);
            else if (k === Qt.Key_End) win.jump(win.count - 1);
            else if (k === Qt.Key_Plus || k === Qt.Key_Equal) view.zoomBy(V.STEP);
            else if (k === Qt.Key_Minus) view.zoomBy(1 / V.STEP);
            else if (k === Qt.Key_0) view.fit();
            else if (k === Qt.Key_1) view.actual();
            else if (k === Qt.Key_R) view.turn(shift ? -90 : 90);
            else if (k === Qt.Key_F || k === Qt.Key_F11) win.fullscreen = !win.fullscreen;
            else if (k === Qt.Key_I) win.infoOn = !win.infoOn;
            else if (k === Qt.Key_E) win.annotate();
            else if (k === Qt.Key_W) win.wallpaper();
            else if (k === Qt.Key_O && shift) win.openWith();
            else if (k === Qt.Key_O) win.openFolder();
            else if (k === Qt.Key_Delete) win.trash();
            else return;
            e.accepted = true;
        }

        PictureView {
            id: view
            anchors.fill: parent
            file: win.file
            dpr: win.devicePixelRatio
            awake: win.visible
            onStepped: d => win.go(d)
            onToggled: win.fullscreen = !win.fullscreen
        }

        Column {
            anchors.centerIn: parent
            visible: win.file === ""
            spacing: Theme.spacing.large
            MaterialIcon { anchors.horizontalCenter: parent.horizontalCenter; icon: "image"; font.pixelSize: 72; color: Theme.colors.m3outline }
            Chip { anchors.horizontalCenter: parent.horizontalCenter; icon: "folder_open"; text: I18n.tr("Chọn ảnh"); onClicked: win.choose() }
        }

        ViewerInfo {
            visible: win.infoOn && win.file !== ""
            anchors { right: parent.right; top: parent.top; margins: Theme.spacing.large }
            file: win.file
            info: win.info
            pixels: view.pixels
        }
        OpenWithList {
            visible: win.pickerOn
            anchors { horizontalCenter: parent.horizontalCenter; bottom: bar.top; bottomMargin: Theme.spacing.normal }
            handlers: win.handlers
            self: "dev.hoangducdt.sell.view"
            onPicked: id => {
                win.pickerOn = false;
                const a = V.launchArgv(id, win.file, I18n.tr("Không mở được bằng ứng dụng này"));
                if (a) Quickshell.execDetached(a);
            }
        }

        StyledRect {
            visible: win.note !== ""
            anchors { horizontalCenter: parent.horizontalCenter; top: parent.top; topMargin: Theme.spacing.large }
            width: Math.min(noteText.implicitWidth + Theme.padding.large * 2, parent.width - Theme.spacing.large * 2)
            height: 36
            radius: height / 2
            color: Theme.colors.m3surfaceContainerHigh
            StyledText { id: noteText; anchors { fill: parent; leftMargin: Theme.padding.large; rightMargin: Theme.padding.large } text: win.note; horizontalAlignment: Text.AlignHCenter }
        }

        HoverHandler { id: mouse; onPointChanged: idle.restart() }
        Timer { id: idle; interval: 2200 }
        StyledRect {
            id: bar
            visible: win.file !== "" && opacity > 0
            opacity: !win.fullscreen || idle.running || win.pickerOn || barHover.hovered ? 1 : 0
            Behavior on opacity { Anim { kind: "effects" } }
            anchors { horizontalCenter: parent.horizontalCenter; bottom: parent.bottom; bottomMargin: Theme.spacing.large }
            width: tools.implicitWidth + Theme.padding.large * 2
            height: tools.implicitHeight + Theme.padding.small * 2
            radius: height / 2
            color: Theme.colors.m3surfaceContainer
            HoverHandler { id: barHover }
            Row {
                id: tools
                anchors.centerIn: parent
                spacing: Theme.spacing.small
                IconButton { icon: "chevron_left"; tooltip: I18n.tr("Ảnh trước"); disabled: win.count < 2; onClicked: win.go(-1) }
                StyledText {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: win.count > 0 && win.index >= 0
                    text: (win.index + 1) + " / " + win.count
                    color: Theme.colors.m3onSurfaceVariant
                }
                IconButton { icon: "chevron_right"; tooltip: I18n.tr("Ảnh sau"); disabled: win.count < 2; onClicked: win.go(1) }
                IconButton { icon: "zoom_out"; tooltip: I18n.tr("Thu nhỏ"); onClicked: view.zoomBy(1 / V.STEP) }
                StyledText {
                    anchors.verticalCenter: parent.verticalCenter
                    width: 52
                    horizontalAlignment: Text.AlignHCenter
                    text: view.ready ? view.percent + "%" : ""
                    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: view.fitted ? view.actual() : view.fit() }
                }
                IconButton { icon: "zoom_in"; tooltip: I18n.tr("Phóng to"); onClicked: view.zoomBy(V.STEP) }
                IconButton { icon: "rotate_right"; tooltip: I18n.tr("Xoay"); onClicked: view.turn(90) }
                IconButton { icon: win.fullscreen ? "fullscreen_exit" : "fullscreen"; tooltip: I18n.tr("Toàn màn hình"); onClicked: win.fullscreen = !win.fullscreen }
                IconButton { icon: "content_copy"; tooltip: I18n.tr("Sao chép"); onClicked: win.copy() }
                IconButton { icon: "edit"; tooltip: I18n.tr("Chú thích ảnh"); onClicked: win.annotate() }
                IconButton { icon: "wallpaper"; tooltip: I18n.tr("Đặt làm hình nền"); onClicked: win.wallpaper() }
                IconButton { icon: "folder_open"; tooltip: I18n.tr("Mở thư mục chứa"); onClicked: win.openFolder() }
                IconButton { icon: "open_in_new"; tooltip: I18n.tr("Mở bằng ứng dụng khác"); toggled: win.pickerOn; onClicked: win.openWith() }
                IconButton { icon: "info"; tooltip: I18n.tr("Thông tin ảnh"); toggled: win.infoOn; onClicked: win.infoOn = !win.infoOn }
                IconButton { icon: "delete"; tooltip: I18n.tr("Bỏ vào thùng rác"); onClicked: win.trash() }
            }
        }
    }
}
