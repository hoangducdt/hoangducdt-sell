import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../view"
import "../edit"
import "../files"
import "../../../lib/viewer.js" as V
import "../../../lib/pdf.js" as P
import "../../../lib/opener.js" as Opener
import "../../../lib/mimeapps.js" as M

FloatingWindow {
    id: win

    readonly property var given: V.args(k => Quickshell.env(k))
    property string file: ""
    property string docTitle: ""
    property var outline: []
    property string trouble: ""
    property string note: ""
    property string hint: ""
    property bool locked: false
    property bool guarded: false
    property bool wrong: false
    property bool ready: false
    property bool again: false
    property bool leaving: false
    property string side: ""
    property bool dark: false
    property bool menuOn: false
    property bool pickerOn: false
    property string mime: ""
    property var handlers: []
    property var trail: []
    property bool finding: false
    property int findId: 0
    property int findTotal: -1
    property var printJob: null
    property bool stale: false
    readonly property bool modal: locked || printCard.open
    readonly property bool printing: printJob !== null || sender.running

    title: file ? (docTitle ? docTitle + " — " : "") + V.nameOf(file) : I18n.tr("Trình xem PDF")
    implicitWidth: 1000
    implicitHeight: 860
    minimumSize: Qt.size(480, 320)
    color: Theme.colors.m3surface
    onClosed: leave()

    function say(text: string): void { note = text; noteTimer.restart(); }
    function show(path: string): void {
        if (!path) return;
        remember();
        dropPrint();
        ready = false;
        again = false;
        file = path;
        trail = [];
        clearDoc();
        mime = "";
        feed.start(path);
    }
    function clearDoc(): void {
        stale = false;
        trouble = "";
        locked = false;
        guarded = false;
        wrong = false;
        docTitle = "";
        outline = [];
        desk.selection = null;
        desk.texts = {};
        desk.pages = [];
        endFind();
    }
    function begin(doc: var): void {
        const s = P.loadState(store.text()), at = ready ? null : P.placeOf(s, file), keepAt = desk.place;
        stale = changed.running || feed.wanted;
        trouble = "";
        locked = false;
        docTitle = doc.title.trim();
        outline = doc.outline;
        desk.texts = {};
        desk.selection = null;
        desk.pages = doc.pages;
        if (!ready) {
            desk.rot = at ? at.rot : 0;
            desk.fit = at ? at.fit : "width";
            if (at) desk.zoom = at.zoom;
        }
        desk.place = at ? { page: at.page, part: at.part } : ready ? keepAt : { page: 0, part: 0 };
        desk.change(() => {});
        if (at && at.page > 0) say(I18n.tr("Đọc tiếp từ trang") + " " + (Math.min(at.page, doc.pages.length - 1) + 1));
        ready = true;
        if (finding) search();
        fetchTexts();
    }
    function refused(why: string): void {
        stale = changed.running || feed.wanted;
        if (why === "secret") { wrong = locked; locked = true; guarded = true; secret.text = ""; secret.input.forceActiveFocus(); return; }
        trouble = why === "missing" ? I18n.tr("Không tìm thấy tệp") : why === "tools" ? I18n.tr("Thiếu gói để đọc PDF: poppler-glib, python-gobject, python-cairo, bubblewrap")
            : why === "fell" ? I18n.tr("Tệp này làm chương trình đọc dừng đột ngột") : I18n.tr("Tệp hỏng hoặc không phải PDF");
        desk.pages = [];
    }
    function hear(m: var): void {
        if (m.ev === "text") {
            const t = {};
            for (const k of Object.keys(desk.texts)) if (Math.abs(Number(k) - desk.current) <= 12) t[k] = desk.texts[k];
            t[m.page] = m;
            desk.texts = t;
        } else if (m.ev === "hits" && m.id === findId) {
            const base = desk.hits.length;
            for (const h of m.hits) desk.hits.push({ page: m.page, boxes: h });
            desk.hitCount = desk.hits.length;
            if (desk.hitAt < 0 && m.page >= desk.current) goHit(base);
        } else if (m.ev === "found" && m.id === findId) {
            findTotal = m.total;
            if (desk.hitAt < 0 && m.total) goHit(0);
        } else if (m.ev === "grab") {
            if (m.text.trim()) { Quickshell.clipboardText = m.text; say(I18n.tr("Đã chép")); } else say(I18n.tr("Không có chữ để chép"));
        } else if (m.ev === "paper" && printJob) sendPrint(feed.folder + "/" + m.file);
        else if (m.ev === "failed" && printJob) { printJob = null; say(I18n.tr("Không in được")); }
    }
    function fetchTexts(): void {
        for (let p = desk.seen.first; p <= desk.seen.last; p++) if (!desk.texts[p] && !feed.broken[p]) feed.send({ op: "text", page: p });
    }

    function beginFind(): void { finding = true; menuOn = false; query.field.forceActiveFocus(); query.field.selectAll(); }
    function clearHits(): void { desk.hitCount = 0; desk.hitAt = -1; desk.hits = []; findTotal = -1; }
    function endFind(): void { finding = false; findId++; clearHits(); feed.send({ op: "find", id: findId, text: "" }); keys.forceActiveFocus(); }
    function search(): void { clearHits(); findId++; feed.send({ op: "find", id: findId, text: query.text }); }
    function goHit(i: int): void { if (i < 0) return; desk.hitAt = i; const h = desk.hits[i]; desk.reveal(h.page, h.boxes[0]); }
    function nextHit(dir: int): void { if (!finding) beginFind(); else goHit(P.nextHit(desk.hits, desk.hitAt, dir)); }

    function jump(page: int, y: real): void { trail = trail.concat([desk.place]).slice(-50); desk.toPage(page, y); }
    function back(): void { if (!trail.length) return; const at = trail[trail.length - 1]; trail = trail.slice(0, -1); desk.settle(at); }
    function follow(link: var): void {
        if (link.page !== undefined) { jump(link.page, link.y); return; }
        const u = P.safeUri(link.uri);
        if (u) Quickshell.execDetached(["xdg-open", u]);
        else say(I18n.tr("Không mở loại liên kết này"));
    }
    function copy(): void { const s = desk.selection ? P.ordered(desk.selection[0], desk.selection[1]) : null; if (s) feed.send({ op: "grab", from: s[0], to: s[1] }); }
    function selectAll(): void { if (desk.pages.length) desk.selection = [[0, 0], [desk.pages.length - 1, 1e9]]; }
    function step(dir: int): void { desk.toPage(desk.current + dir, 0); }
    function setSide(m: string): void { side = m; keep.restart(); }
    function flipSide(): void { setSide(side ? "" : outline.length ? "outline" : "thumbs"); }
    function zoomBy(dir: int): void { desk.zoomTo(P.zoomStep(desk.zoom, dir), desk.width / 2, desk.height / 2); }
    function closeAll(): bool { const any = menuOn || pickerOn; menuOn = false; pickerOn = false; return any; }

    function remember(): void {
        store.reload();
        let s = P.loadState(store.text());
        s.side = side;
        s.dark = dark;
        if (file && ready && desk.pages.length) s = P.keepPlace(s, file, { page: desk.place.page, part: desk.place.part, zoom: desk.zoom, fit: desk.fit, rot: desk.rot, when: Date.now() });
        store.setText(P.saveState(s));
    }
    function leave(): void { if (leaving) return; leaving = true; remember(); lastly.start(); feed.stop(); }
    function choose(): void {
        FilePicker.pick({ title: I18n.tr("Chọn tệp PDF"), start: file ? V.dirOf(file) + "/" : "", filters: ["PDF | *.pdf *.PDF"] }, p => { if (p) show(p); });
    }
    function openWith(): void { menuOn = false; pickerOn = !pickerOn; if (pickerOn) { probe.command = V.infoArgv(file); probe.rerun(); } }
    function printOut(): void {
        if (printing) { say(I18n.tr("Đang gửi bản in trước, chờ một chút")); return; }
        if (stale) { say(I18n.tr("Tài liệu đang tải lại, chờ một chút")); return; }
        if (desk.pages.length) { closeAll(); printCard.begin(file); }
    }
    function dropPrint(): void {
        if (!printCard.open && !printJob) return;
        printCard.open = false;
        printJob = null;
        keys.forceActiveFocus();
        say(I18n.tr("Tài liệu đã đổi, chưa in gì"));
    }
    function sendPrint(path: string): void {
        const j = printJob;
        printJob = null;
        sender.command = P.printArgv(path, j.printer, j.range, j.copies, V.nameOf(j.file));
        sender.running = true;
    }
    function act(id: string): void {
        closeAll();
        if (id === "open") choose();
        else if (id === "print") printOut();
        else if (id === "with") openWith();
        else if (id === "folder") Quickshell.execDetached(Opener.dirArgv(V.dirOf(file)));
        else if (id === "dark") { dark = !dark; keep.restart(); }
        else if (id === "left") desk.setRot(desk.rot - 90);
        else if (id === "right") desk.setRot(desk.rot + 90);
        else if (id === "full") win.fullscreen = !win.fullscreen;
    }

    Component.onCompleted: {
        const s = P.loadState(store.text());
        side = s.side;
        dark = s.dark;
        for (const f of given.slice(1)) Quickshell.execDetached([Quickshell.shellDir + "/scripts/app.sh", "pdf", f]);
        if (given.length) show(given[0]);
    }

    PdfReader { id: feed; onOpened: doc => win.begin(doc); onRefused: why => win.refused(why); onHeard: m => win.hear(m); onStopped: if (win.leaving) Qt.quit() }
    Timer { id: lastly; interval: 1500; onTriggered: Qt.quit() }
    FileView { id: store; path: Paths.stateDir + "/pdf.json"; blockAllReads: true; blockWrites: true; atomicWrites: true; printErrors: false }
    FileView { path: win.file; preload: false; watchChanges: win.file !== ""; printErrors: false; onFileChanged: { win.stale = true; win.dropPrint(); changed.restart(); } }
    Timer { id: changed; interval: 900; onTriggered: { win.remember(); feed.start(win.file); } }
    Timer { id: keep; interval: 800; onTriggered: win.remember() }
    Timer { id: noteTimer; interval: 2500; onTriggered: win.note = "" }
    Timer { id: reading; interval: 60; onTriggered: win.fetchTexts() }
    Timer { id: typing; interval: 250; onTriggered: win.search() }
    RerunProcess {
        id: probe
        stdout: StdioCollector {
            onStreamFinished: {
                const i = V.parseInfo(text);
                if (!i) return;
                win.mime = i.mime;
                finder.command = ["sh", "-c", M.HANDLERS_SH, "sh", i.mime];
                finder.rerun();
            }
        }
    }
    RerunProcess { id: finder; stdout: StdioCollector { onStreamFinished: win.handlers = M.parseHandlers(text) } }
    Process {
        id: sender
        stderr: StdioCollector { id: sendErr }
        onExited: code => { if (win.guarded) feed.send({ op: "drop", paper: true }); win.say(code ? I18n.tr("Không in được") + ": " + sendErr.text.trim().split("\n").pop() : I18n.tr("Đã gửi tới máy in")); }
    }
    IpcHandler {
        target: "pdf"
        function open(path: string): string { if (path[0] !== "/") return "no"; win.show(path); return "ok"; }
        function page(n: int): string { desk.toPage(n - 1, 0); return "ok"; }
        function zoom(z: real): string { desk.zoomTo(z, desk.width / 2, desk.height / 2); return "ok"; }
        function fit(f: string): string { desk.setFit(f === "page" ? "page" : "width"); return "ok"; }
        function act(id: string): string { win.act(id); return "ok"; }
        function side(mode: string): string { win.setSide(mode === "outline" || mode === "thumbs" ? mode : ""); return "ok"; }
        function find(text: string): string { win.beginFind(); query.text = text; return "ok"; }
        function state(): string {
            return JSON.stringify({ file: win.file, pages: desk.pages.length, page: desk.current + 1, place: desk.place, zoom: desk.zoom, fit: desk.fit, rot: desk.rot, side: win.side, slots: desk.slots, hits: desk.hitCount, hit: desk.hitAt, total: win.findTotal, selection: desk.selection, locked: win.locked, wrong: win.wrong, trouble: win.trouble, note: win.note, outline: win.outline.length, live: feed.live, texts: Object.keys(desk.texts).length, broken: Object.keys(feed.broken), worker: feed.pid });
        }
    }

    Item {
        id: keys
        anchors.fill: parent
        focus: true
        FocusKeeper {}
        Keys.onPressed: e => {
            const ctrl = e.modifiers & Qt.ControlModifier, shift = e.modifiers & Qt.ShiftModifier, alt = e.modifiers & Qt.AltModifier, k = e.key;
            if (win.modal) { if (ctrl && (k === Qt.Key_W || k === Qt.Key_Q)) { win.leave(); e.accepted = true; } return; }
            if (k === Qt.Key_Escape) { if (win.closeAll()) return; if (win.finding) win.endFind(); else if (desk.selection) desk.selection = null; else if (win.fullscreen) win.fullscreen = false; }
            else if (ctrl && (k === Qt.Key_W || k === Qt.Key_Q)) win.leave();
            else if (ctrl && k === Qt.Key_O) win.choose();
            else if (ctrl && k === Qt.Key_P) win.printOut();
            else if (ctrl && k === Qt.Key_F) win.beginFind();
            else if (ctrl && k === Qt.Key_C) win.copy();
            else if (ctrl && k === Qt.Key_A) win.selectAll();
            else if (k === Qt.Key_F3 || (ctrl && k === Qt.Key_G)) win.nextHit(shift ? -1 : 1);
            else if (ctrl && (k === Qt.Key_Plus || k === Qt.Key_Equal)) win.zoomBy(1);
            else if (ctrl && k === Qt.Key_Minus) win.zoomBy(-1);
            else if (ctrl && k === Qt.Key_0) desk.zoomTo(1, desk.width / 2, desk.height / 2);
            else if (alt && k === Qt.Key_Left) win.back();
            else if (ctrl || alt) return;
            else if (k === Qt.Key_W) desk.setFit("width");
            else if (k === Qt.Key_E) desk.setFit("page");
            else if (k === Qt.Key_R) desk.setRot(desk.rot + (shift ? -90 : 90));
            else if (k === Qt.Key_I) win.act("dark");
            else if (k === Qt.Key_F9) win.flipSide();
            else if (k === Qt.Key_F11 || k === Qt.Key_F) win.fullscreen = !win.fullscreen;
            else if (k === Qt.Key_Down || k === Qt.Key_J) desk.scrollBy(0, 60);
            else if (k === Qt.Key_Up || k === Qt.Key_K) desk.scrollBy(0, -60);
            else if (k === Qt.Key_Left || k === Qt.Key_Right) { if (desk.wide > desk.width + 1) desk.scrollBy(k === Qt.Key_Left ? -60 : 60, 0); else win.step(k === Qt.Key_Left ? -1 : 1); }
            else if (k === Qt.Key_PageDown || (k === Qt.Key_Space && !shift)) desk.scrollBy(0, desk.height * 0.9);
            else if (k === Qt.Key_PageUp || k === Qt.Key_Space) desk.scrollBy(0, -desk.height * 0.9);
            else if (k === Qt.Key_N) win.step(1);
            else if (k === Qt.Key_P) win.step(-1);
            else if (k === Qt.Key_Home) desk.scrollTo(desk.scrollX, 0);
            else if (k === Qt.Key_End) desk.scrollTo(desk.scrollX, desk.low);
            else return;
            e.accepted = true;
        }

        Item {
            anchors.fill: parent
            enabled: !win.modal

            StyledRect {
                id: bar
                visible: win.file !== "" && !win.fullscreen
                anchors { left: parent.left; right: parent.right; top: parent.top }
                height: visible ? 52 : 0
                color: Theme.colors.m3surfaceContainer
                RowLayout {
                    anchors { fill: parent; leftMargin: Theme.padding.normal; rightMargin: Theme.padding.normal }
                    spacing: Theme.spacing.small
                    IconButton { icon: "side_navigation"; toggled: win.side !== ""; tooltip: I18n.tr("Mục lục, ảnh trang"); onClicked: win.flipSide() }
                    IconButton { visible: win.trail.length > 0; icon: "undo"; tooltip: I18n.tr("Về chỗ vừa đọc"); onClicked: win.back() }
                    StyledText { visible: bar.width > 760; Layout.fillWidth: true; text: win.docTitle || V.nameOf(win.file); elide: Text.ElideRight }
                    Item { visible: bar.width <= 760; Layout.fillWidth: true }
                    StyledRect {
                        visible: desk.pages.length > 0
                        implicitWidth: numbers.implicitWidth + Theme.padding.normal * 2
                        implicitHeight: 34
                        radius: Theme.rounding.small
                        color: Theme.colors.m3surfaceContainerHighest
                        Row {
                            id: numbers
                            anchors.centerIn: parent
                            TextInput {
                                id: number
                                width: Math.max(28, implicitWidth)
                                horizontalAlignment: TextInput.AlignRight
                                color: Theme.colors.m3onSurface
                                selectionColor: Theme.colors.m3primary
                                selectedTextColor: Theme.colors.m3onPrimary
                                font { family: Theme.fontFamily; pixelSize: Theme.fontSize.normal }
                                validator: IntValidator { bottom: 1; top: 999999 }
                                selectByMouse: true
                                onActiveFocusChanged: if (activeFocus) Qt.callLater(selectAll)
                                onAccepted: { win.jump(Number(text) - 1, 0); keys.forceActiveFocus(); }
                                Keys.onEscapePressed: keys.forceActiveFocus()
                                Binding { target: number; property: "text"; value: String(desk.current + 1); when: !number.activeFocus }
                            }
                            StyledText { text: " / " + desk.pages.length; color: Theme.colors.m3onSurfaceVariant }
                        }
                    }
                    IconButton { icon: "zoom_out"; tooltip: I18n.tr("Thu nhỏ"); onClicked: win.zoomBy(-1) }
                    StyledText { Layout.preferredWidth: 48; horizontalAlignment: Text.AlignHCenter; text: Math.round(desk.zoom * 100) + "%"; MouseArea { anchors.fill: parent; onClicked: desk.zoomTo(1, desk.width / 2, desk.height / 2) } }
                    IconButton { icon: "zoom_in"; tooltip: I18n.tr("Phóng to"); onClicked: win.zoomBy(1) }
                    IconButton { icon: desk.fit === "width" ? "fit_page" : "fit_width"; tooltip: desk.fit === "width" ? I18n.tr("Vừa cả trang") : I18n.tr("Vừa chiều ngang"); onClicked: desk.setFit(desk.fit === "width" ? "page" : "width") }
                    IconButton { icon: "search"; toggled: win.finding; tooltip: I18n.tr("Tìm trong tài liệu"); onClicked: win.finding ? win.endFind() : win.beginFind() }
                    IconButton { icon: "more_vert"; toggled: win.menuOn; tooltip: I18n.tr("Thêm"); onClicked: { win.pickerOn = false; win.menuOn = !win.menuOn; } }
                }
            }

            PdfSide {
                id: panel
                visible: win.side !== "" && desk.pages.length > 0 && !win.fullscreen
                anchors { left: parent.left; top: bar.bottom; bottom: parent.bottom }
                width: visible ? Math.max(220, Math.min(260, win.width * 0.4)) : 0
                reader: feed
                mode: win.side === "outline" ? "outline" : "thumbs"
                pages: desk.pages
                outline: win.outline
                current: desk.current
                onChosen: m => win.setSide(m)
                onPicked: (page, y) => win.jump(page, y)
                onLinked: l => win.follow(l)
            }
            PdfDesk {
                id: desk
                anchors { left: panel.right; right: parent.right; top: bar.bottom; bottom: parent.bottom }
                reader: feed
                dark: win.dark
                onSeenChanged: reading.restart()
                onPlaceChanged: keep.restart()
                onLinked: l => win.follow(l)
                onPointed: l => win.hint = l ? l.uri ?? I18n.tr("Trang") + " " + (l.page + 1) : ""
                onTouched: { win.closeAll(); keys.forceActiveFocus(); }
                onMenuAsked: win.menuOn = true
            }
            DropArea {
                anchors.fill: parent
                onDropped: d => { const p = d.urls.map(u => decodeURIComponent(String(u).replace(/^file:\/\//, ""))).filter(x => x[0] === "/"); if (p.length) { win.show(p[0]); d.accept(Qt.CopyAction); } }
            }

            Column {
                anchors.centerIn: parent
                visible: win.file === ""
                spacing: Theme.spacing.large
                MaterialIcon { anchors.horizontalCenter: parent.horizontalCenter; icon: "picture_as_pdf"; font.pixelSize: 72; color: Theme.colors.m3outline }
                Chip { anchors.horizontalCenter: parent.horizontalCenter; icon: "folder_open"; text: I18n.tr("Chọn tệp PDF"); onClicked: win.choose() }
            }
            Column {
                anchors.centerIn: parent
                width: parent.width - Theme.spacing.large * 4
                visible: win.trouble !== ""
                spacing: Theme.spacing.normal
                MaterialIcon { anchors.horizontalCenter: parent.horizontalCenter; icon: "error"; font.pixelSize: 56; color: Theme.colors.m3error }
                StyledText { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: V.nameOf(win.file); elide: Text.ElideMiddle }
                StyledText { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: win.trouble; wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant }
                Chip { anchors.horizontalCenter: parent.horizontalCenter; icon: "refresh"; text: I18n.tr("Thử lại"); onClicked: win.show(win.file) }
            }

            StyledRect {
                visible: win.finding
                anchors { right: parent.right; top: bar.bottom; margins: Theme.spacing.normal; rightMargin: Theme.spacing.large }
                width: Math.min(460, parent.width - Theme.spacing.large * 2)
                height: 52
                radius: Theme.rounding.large
                color: Theme.colors.m3surfaceContainerHigh
                MouseArea { anchors.fill: parent }
                RowLayout {
                    anchors { fill: parent; leftMargin: 6; rightMargin: 6 }
                    spacing: 2
                    EditField {
                        id: query
                        Layout.fillWidth: true
                        placeholder: I18n.tr("Tìm trong tài liệu")
                        onTextChanged: if (win.finding) typing.restart()
                        field.Keys.onPressed: e => {
                            e.accepted = true;
                            const back = e.modifiers & Qt.ShiftModifier;
                            if (e.key === Qt.Key_Escape) win.endFind();
                            else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter || e.key === Qt.Key_F3) win.nextHit(back ? -1 : 1);
                            else e.accepted = false;
                        }
                    }
                    StyledText { Layout.preferredWidth: Math.max(56, implicitWidth); horizontalAlignment: Text.AlignHCenter; text: !query.text.trim() ? "" : win.findTotal === 0 ? I18n.tr("Không thấy") : (desk.hitAt + 1) + " / " + desk.hitCount + (win.findTotal < 0 ? "…" : win.findTotal >= 5000 ? "+" : ""); color: win.findTotal === 0 ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant }
                    IconButton { icon: "keyboard_arrow_up"; tooltip: I18n.tr("Chỗ trước"); disabled: desk.hitCount === 0; onClicked: win.nextHit(-1) }
                    IconButton { icon: "keyboard_arrow_down"; tooltip: I18n.tr("Chỗ sau"); disabled: desk.hitCount === 0; onClicked: win.nextHit(1) }
                    IconButton { icon: "close"; tooltip: I18n.tr("Đóng"); onClicked: win.endFind() }
                }
            }
            StyledRect {
                visible: win.menuOn
                anchors { right: parent.right; top: bar.bottom; margins: Theme.spacing.small }
                width: 270
                height: menu.implicitHeight + Theme.padding.normal * 2
                radius: Theme.rounding.normal
                color: Theme.colors.m3surfaceContainerHigh
                MouseArea { anchors.fill: parent }
                ColumnLayout {
                    id: menu
                    anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.normal }
                    spacing: 0
                    MenuRow { visible: desk.selection !== null; icon: "content_copy"; label: I18n.tr("Chép"); onActivated: { win.menuOn = false; win.copy(); } }
                    MenuRow { icon: "folder_open"; label: I18n.tr("Mở tệp…"); onActivated: win.act("open") }
                    MenuRow { icon: "print"; label: I18n.tr("In…"); dim: desk.pages.length === 0; onActivated: win.act("print") }
                    MenuRow { icon: "rotate_left"; label: I18n.tr("Xoay trái"); onActivated: win.act("left") }
                    MenuRow { icon: "rotate_right"; label: I18n.tr("Xoay phải"); onActivated: win.act("right") }
                    MenuRow { icon: "contrast"; check: win.dark ? 1 : 0; label: I18n.tr("Nền tối, chữ sáng"); onActivated: win.act("dark") }
                    MenuRow { icon: "fullscreen"; label: I18n.tr("Toàn màn hình"); onActivated: win.act("full") }
                    MenuRow { icon: "open_in_new"; label: I18n.tr("Mở bằng ứng dụng khác"); onActivated: win.act("with") }
                    MenuRow { icon: "folder"; label: I18n.tr("Mở thư mục chứa tệp"); onActivated: win.act("folder") }
                }
            }
            OpenWithList {
                visible: win.pickerOn && win.mime !== ""
                self: "dev.hoangducdt.sell.pdf"
                anchors { right: parent.right; top: bar.bottom; margins: Theme.spacing.small }
                handlers: win.handlers
                onPicked: id => { win.pickerOn = false; const a = V.launchArgv(id, win.file, I18n.tr("Không mở được bằng ứng dụng này")); if (a) Quickshell.execDetached(a); }
            }
            StyledRect {
                visible: win.note !== "" || win.hint !== ""
                anchors { horizontalCenter: desk.horizontalCenter; bottom: parent.bottom; bottomMargin: Theme.spacing.large }
                width: Math.min(noteText.implicitWidth + Theme.padding.large * 2, desk.width - Theme.spacing.large * 2)
                height: 36
                radius: height / 2
                color: Theme.colors.m3surfaceContainerHigh
                StyledText { id: noteText; anchors { fill: parent; leftMargin: Theme.padding.large; rightMargin: Theme.padding.large } text: win.note || win.hint; horizontalAlignment: Text.AlignHCenter; elide: Text.ElideMiddle }
            }
        }

        PdfCard {
            open: win.locked
            title: I18n.tr("Tài liệu có mật khẩu")
            accept: I18n.tr("Mở")
            ready: secret.text !== ""
            onAccepted: { const s = secret.text; secret.text = ""; if (s) feed.unlock(s); }
            onClosed: win.leave()
            StyledText { width: parent.width; text: V.nameOf(win.file); color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideMiddle }
            DialogField { id: secret; width: parent.width; hides: true; bad: win.wrong; hint: I18n.tr("Mật khẩu"); onAccepted: { const s = text; text = ""; if (s) feed.unlock(s); } onEscaped: win.leave() }
            StyledText { visible: win.wrong; text: I18n.tr("Sai mật khẩu"); size: "small"; color: Theme.colors.m3error }
        }
        PdfPrint {
            id: printCard
            count: desk.pages.length
            onClosed: { open = false; keys.forceActiveFocus(); }
            onSent: (name, range, copies) => {
                win.printJob = { printer: name, range, copies, file: printCard.doc };
                keys.forceActiveFocus();
                if (win.guarded) { win.say(I18n.tr("Đang chuẩn bị bản in…")); feed.paper(); } else win.sendPrint(printCard.doc);
            }
        }
    }
}
