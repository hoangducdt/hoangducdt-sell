import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../pdf"
import "../files"
import "../../../lib/downloads.js" as D
import "../../../lib/sysinfo.js" as Sys
import "../../../lib/opener.js" as Opener
import "../../../lib/proc.js" as Proc

FloatingWindow {
    id: win

    readonly property var given: D.given(k => Quickshell.env(k))
    property string view: "all"
    readonly property var rows: D.shown(link.jobs, view, seeking ? seek.text : "")
    property bool seeking: false
    property string lastCopied: ""
    property int chosen: 0
    property int opened: 0
    property var partDetail: null
    readonly property var openedJob: opened ? link.jobs.find(j => j.id === opened) ?? null : null
    readonly property string look: link.settings.look || "map"
    onOpenedJobChanged: if (opened && !D.splits(openedJob)) openParts(0)
    function openParts(id: int): void { opened = id; partDetail = null; if (id) link.send({ op: "parts", id: id }); }
    property string note: ""
    property string sheet: ""
    property int relinking: 0
    property string into: ""
    property bool classifyFiles: false
    property bool video: false
    property string lookingAt: ""
    property var found: null
    property string lookTrouble: ""
    property int quality: 0
    property var subs: []
    property bool loose: false
    property string sound: ""
    property string box: ""
    property string login: ""
    property bool whole: false
    property var picked: []
    property int turn: 0
    property bool more: false
    onLoginChanged: relook()
    onWholeChanged: relook()
    property var shownPicks: []
    readonly property var typed: sheet === "add" ? D.links(address.text) : []
    readonly property bool modal: sheet !== "" || detail.open
    readonly property bool torrentTyped: typed.length > 0 && typed.every(D.isTorrent)
    onTypedChanged: { if (typed.length !== 1 || D.isTorrent(typed[0])) video = false; else if (D.looksVideo(typed[0])) video = true; if (typed[0] !== lookingAt) forgetLook(); }
    onVideoChanged: look()
    function forgetLook(): void { lookingAt = ""; found = null; lookTrouble = ""; quality = 0; subs = []; picked = []; whole = false; if (video) lookSoon.restart(); }
    function look(): void {
        if (!video || typed.length !== 1 || lookingAt === typed[0]) return;
        lookingAt = typed[0];
        found = null; lookTrouble = ""; picked = []; subs = [];
        link.send({ op: "look", id: ++turn, url: lookingAt, whole: whole, media: { login: login } });
    }
    function relook(): void { if (!lookingAt) return; lookingAt = ""; look(); }
    readonly property real rate: D.totalRate(link.jobs)
    function focusAddress(): void { address.input.forceActiveFocus(); address.input.selectAll(); }

    title: I18n.tr("Tải xuống") + (rate > 0 ? " — " + Sys.formatBytes(rate) + "/s" : "")
    implicitWidth: 760
    implicitHeight: 620
    minimumSize: Qt.size(420, 320)
    color: Theme.colors.m3surface
    onClosed: Qt.quit()

    function say(text: string): void { note = text; noteTimer.restart(); }
    function add(text: string, hash: string, dir: string): int {
        const l = D.links(text);
        if (!l.length) { say(I18n.tr("Không thấy liên kết, magnet hay tệp .torrent nào")); return 0; }
        const one = l.length === 1 && video && sheet === "add";
        const how = one ? D.mediaOf({ quality: quality, subs: subs, loose: loose, sound: sound, box: box, login: login }) : null;
        if (one && D.listed(found)) {
            for (const url of picked) link.send({ op: "add", url: url, dir: dir, media: how });
            return picked.length;
        }
        const plain = sheet === "add" && !video && extras.visible ? { name: l.length === 1 ? rename.text.trim() : "", visit: D.headers(headers.text) || {}, login: login } : {};
        if (one && !D.isTorrent(l[0])) link.send({ op: "add", url: l[0], dir: dir, media: how, name: rename.text.trim() });
        else for (const m of D.plainAdds(l, hash, dir, plain)) link.send(m);
        return l.length;
    }
    function give(text: string): int {
        const l = D.links(text);
        if (!l.length) say(I18n.tr("Không thấy liên kết, magnet hay tệp .torrent nào"));
        for (const m of D.plainAdds(l, "", "")) link.send(m);
        return l.length;
    }
    function begin(text: string): void { sheet = "add"; video = false; address.text = text; into = ""; sum.text = ""; rename.text = ""; headers.text = ""; login = ""; more = false; focusAddress(); }
    function beginPaste(): void { const l = D.links(Quickshell.clipboardText); begin(l.join("\n")); if (!l.length) say(I18n.tr("Clipboard không có liên kết")); }
    function finish(): void {
        if (sheet === "add") {
            const f = D.addForm(address.text, sum.text);
            if (video && (!found || (D.listed(found) && !picked.length))) return;
            if (f.badHash && !video && !torrentTyped) { say(I18n.tr("Mã kiểm không phải SHA-256 hay SHA-512: sửa hoặc xoá mã rồi tải")); return; }
            if (extras.visible && !video && !D.headers(headers.text)) { say(I18n.tr("Mỗi dòng header có dạng Tên: giá trị")); return; }
            if (!add(address.text, f.hash, into)) return;
        }
        else if (sheet === "relink") {
            const l = D.links(address.text);
            if (!l.length || D.isTorrent(l[0])) { say(I18n.tr("Không thấy liên kết tải được")); return; }
            link.send({ op: "relink", id: relinking, url: l[0] });
        }
        leaveSheet();
    }
    function leaveSheet(): void { sheet = ""; keys.forceActiveFocus(); }
    function ask(job: var, what: string): void {
        if (!job) return;
        if (what === "open") Quickshell.execDetached(["xdg-open", job.dir + "/" + job.name]);
        else if (what === "folder") Quickshell.execDetached(Opener.dirArgv(job.dir));
        else if (what === "files") detail.show(job);
        else if (what === "relink") { relinking = job.id; sheet = "relink"; address.text = ""; focusAddress(); }
        else link.send({ op: what, id: job.id });
    }
    function current(): var { return rows.find(j => j.id === chosen) ?? null; }
    function move(by: int): void {
        if (!rows.length) return;
        const at = rows.findIndex(j => j.id === chosen), to = at < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, at + by));
        chosen = rows[to].id;
        list.positionViewAtIndex(to, ListView.Contain);
    }
    function toggle(): void { const j = current(); if (j) { const a = D.actions(j); ask(j, a.includes("resume") ? "resume" : a[0]); } }
    function pickDir(then: var): void { FilePicker.pick({ title: I18n.tr("Chọn thư mục tải về"), folder: true, start: (into || link.settings.dir) + "/" }, p => { if (p) then(p); }); }

    Component.onCompleted: { for (const m of D.plainAdds(given, "", "")) link.send(m); keys.forceActiveFocus(); }
    function seekNow(): void { seeking = true; seek.field.forceActiveFocus(); seek.field.selectAll(); }
    function leaveSeek(): void { seeking = false; seek.text = ""; keys.forceActiveFocus(); }
    function noticeCopy(text: string): void {
        const l = D.copied(text), joined = l.join("\n");
        if (!l.length || joined === lastCopied || detail.open || (sheet && sheet !== "add") || (sheet === "add" && address.text)) return;
        lastCopied = joined;
        begin(joined);
        raiser.running = true;
    }
    Process {
        id: copies
        property bool primed: false
        running: link.settings.watch === true
        command: Proc.guarded(["wl-paste", "--type", "text", "--watch", "sh", "-c", "head -c 65536; printf '\\036'"])
        onRunningChanged: primed = false
        stdout: SplitParser {
            splitMarker: "\u001e"
            onRead: text => { if (copies.primed) win.noticeCopy(text); else { win.lastCopied = D.copied(text).join("\n"); copies.primed = true; } }
        }
    }
    readonly property bool closing: link.after === "close" && link.leaving > 0 && link.leaving <= 1
    onClosingChanged: if (closing) closeSoon.start()
    Timer { id: closeSoon; interval: 900; onTriggered: Qt.quit() }
    function afterText(how: string): string { return ({ close: I18n.tr("Đóng cửa sổ"), sleep: I18n.tr("Ngủ"), off: I18n.tr("Tắt máy") })[how] || I18n.tr("Không làm gì"); }
    function offerPick(): void {
        if (sheet || detail.open) return;
        const j = link.jobs.find(x => D.phase(x) === "pick" && shownPicks.indexOf(x.id) < 0);
        if (!j) return;
        shownPicks = shownPicks.concat([j.id]);
        detail.show(j);
    }
    Connections { target: link; function onJobsChanged(): void { win.offerPick(); } }

    GetLink { id: link; onRefused: why => { const t = D.refusalText(why); if (t) win.say(I18n.tr(t)); }
        onLooked: m => { if (m.ask !== win.turn || m.url !== win.lookingAt) return; win.found = m.found || null; win.lookTrouble = m.trouble || ""; win.picked = (win.found?.entries ?? []).map(e => e.url); }
        onFiled: m => detail.filed(m)
        onDetailed: m => detail.detailed(m)
        onParted: m => { if (m.id === win.opened) win.partDetail = m; }
    }
    Timer { running: win.openedJob !== null; interval: 1000; repeat: true; onTriggered: link.send({ op: "parts", id: win.opened }) }
    Timer { id: lookSoon; interval: 600; onTriggered: win.look() }
    Timer { id: noteTimer; interval: 3500; onTriggered: win.note = "" }
    Process {
        id: raiser
        command: Proc.run(["niri", "msg", "--json", "windows"])
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const w = JSON.parse(text).find(x => x.app_id === "dev.hoangducdt.sell.get");
                    if (w) Quickshell.execDetached(["niri", "msg", "action", "focus-window", "--id", String(w.id)]);
                } catch (e) { console.warn("niri:", e); }
            }
        }
    }
    IpcHandler {
        target: "downloads"
        function raise(): string { raiser.running = true; return "ok"; }
        function add(url: string): string { return win.give(url) ? "ok" : "no"; }
        function act(id: int, what: string): string { win.ask(link.jobs.find(j => j.id === id), what); return "ok"; }
        function set(settings: string): string { try { link.send(Object.assign(JSON.parse(settings), { op: "set" })); return "ok"; } catch (e) { return "no"; } }
        function sheetAdd(url: string, asVideo: bool): string { win.begin(url); win.video = asVideo; return "ok"; }
        function choose(quality: int, subs: string): string { win.quality = quality; win.subs = subs ? subs.split(",") : []; return "ok"; }
        function accept(): string { win.finish(); return "ok"; }
        function files(id: int): string { const j = link.jobs.find(x => x.id === id); if (!j || !j.torrent) return "no"; detail.show(j); return "ok"; }
        function pickFiles(bits: string): string { if (!detail.open || !/^[01]+$/.test(bits)) return "no"; detail.want = bits.split("").map(c => c === "1"); detail.accept(); return "ok"; }
        function torrentTab(tab: string): string { detail.tab = tab; detail.ask(); return "ok"; }
        function all(what: string): string { link.send({ op: what === "pause" ? "pauseAll" : "resumeAll" }); return "ok"; }
        function after(how: string): string { link.send({ op: "after", name: how }); return "ok"; }
        function parts(id: int, look: string): string { if (look) link.send({ op: "set", style: look }); win.openParts(id); return "ok"; }
        function find(text: string): string { win.seekNow(); seek.text = text; return "ok"; }
        function extra(name: string, lines: string): string { win.more = true; rename.text = name; headers.text = lines; return "ok"; }
        function sheet(name: string): string { win.sheet = name; return "ok"; }
        function state(): string { return JSON.stringify({ shown: win.rows.map(j => j.id), after: link.after, leaving: link.leaving, jobs: link.jobs, settings: link.settings, failure: link.failure, ready: link.ready, sheet: win.sheet, note: win.note, found: win.found, picked: win.picked, whole: win.whole, lookTrouble: win.lookTrouble, chosen: win.chosen, view: win.view,
                                                   torrent: detail.open ? { id: detail.jobId, tab: detail.tab, files: detail.files, want: detail.want, detail: detail.detail } : null }); }
    }

    Item {
        id: keys
        anchors.fill: parent
        focus: true
        FocusKeeper {}
        Keys.onPressed: e => {
            const ctrl = e.modifiers & Qt.ControlModifier, k = e.key;
            if (k === Qt.Key_Escape && detail.open) detail.leave();
            else if (k === Qt.Key_Escape && win.sheet) win.leaveSheet();
            else if (detail.open) return;
            else if (ctrl && (k === Qt.Key_W || k === Qt.Key_Q)) Qt.quit();
            else if (win.sheet) return;
            else if (ctrl && k === Qt.Key_V) win.beginPaste();
            else if (ctrl && k === Qt.Key_N) win.begin("");
            else if (ctrl && k === Qt.Key_F) win.seekNow();
            else if (k === Qt.Key_Escape && win.seeking) win.leaveSeek();
            else if (ctrl) return;
            else if (k === Qt.Key_Down || k === Qt.Key_J) win.move(1);
            else if (k === Qt.Key_Up || k === Qt.Key_K) win.move(-1);
            else if (k === Qt.Key_Space || k === Qt.Key_Return || k === Qt.Key_Enter) win.toggle();
            else if (k === Qt.Key_Delete) { const j = win.current(), what = e.modifiers & Qt.ShiftModifier ? "erase" : "remove"; if (j && D.actions(j).includes(what)) win.ask(j, what); }
            else return;
            e.accepted = true;
        }
        Item {
            anchors.fill: parent
            enabled: !win.modal

            DropArea {
                id: drop
                anchors.fill: parent
                onDropped: d => {
                    const text = d.hasUrls ? d.urls.map(u => String(u)).join("\n") : d.text;
                    if (D.links(text).length) { d.accept(Qt.CopyAction); win.begin(D.links(text).join("\n")); }
                }
            }

            RowLayout {
                id: bar
                readonly property bool tight: win.width < 720 * Theme.fontScale
                anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.normal }
                spacing: Theme.spacing.small
                Chip { icon: "add_link"; text: bar.tight ? "" : I18n.tr("Thêm liên kết"); tooltip: bar.tight ? I18n.tr("Thêm liên kết") : ""; selected: true; onClicked: win.beginPaste() }
                Chip { icon: "file_open"; text: bar.tight ? "" : I18n.tr("Mở tệp .torrent"); tooltip: bar.tight ? I18n.tr("Mở tệp .torrent") : ""; onClicked: FilePicker.pick({ title: I18n.tr("Chọn tệp .torrent"), start: link.settings.dir + "/" }, p => { if (p && D.isTorrent(p)) win.begin(p); else if (p) win.say(I18n.tr("Không phải tệp .torrent")); }) }
                Item { Layout.fillWidth: true }
                Repeater {
                    model: D.VIEWS
                    Chip {
                        required property string modelData
                        text: modelData === "all" ? I18n.tr("Tất cả") : modelData === "active" ? I18n.tr("Đang tải") : I18n.tr("Đã xong")
                        selected: win.view === modelData
                        onClicked: win.view = modelData
                    }
                }
                IconButton { icon: "search"; tooltip: I18n.tr("Tìm trong danh sách (Ctrl+F)"); onClicked: win.seeking ? win.leaveSeek() : win.seekNow() }
                IconButton { icon: "pause_circle"; tooltip: I18n.tr("Tạm dừng tất cả"); enabled: D.anyToPause(link.jobs); opacity: enabled ? 1 : 0.4; onClicked: link.send({ op: "pauseAll" }) }
                IconButton { icon: "play_circle"; tooltip: I18n.tr("Tải tiếp tất cả"); enabled: D.anyToResume(link.jobs); opacity: enabled ? 1 : 0.4; onClicked: link.send({ op: "resumeAll" }) }
                IconButton { icon: "mop"; tooltip: I18n.tr("Dọn các mục đã xong khỏi danh sách, giữ tệp"); enabled: link.jobs.some(j => j.state === "done"); opacity: enabled ? 1 : 0.4; onClicked: link.send({ op: "clear" }) }
                IconButton { icon: "tune"; tooltip: I18n.tr("Cài đặt tải xuống"); onClicked: win.sheet = "tune" }
            }
            Column {
                id: below
                anchors { left: parent.left; right: parent.right; top: bar.bottom; margins: Theme.padding.normal; topMargin: leaving.visible || seek.visible ? Theme.padding.normal : 0 }
                spacing: Theme.spacing.small
                StyledRect {
                    id: leaving
                    visible: link.leaving > 0
                    width: parent.width; height: 52; radius: Theme.rounding.normal; color: Theme.colors.m3tertiaryContainer
                    RowLayout {
                        anchors { fill: parent; leftMargin: Theme.padding.large; rightMargin: Theme.padding.normal }
                        StyledText { Layout.fillWidth: true; elide: Text.ElideRight; color: Theme.colors.m3onTertiaryContainer; text: I18n.tr("Đã tải xong hết. %1 sau %2 giây").arg(win.afterText(link.after)).arg(link.leaving) }
                        Chip { icon: "close"; text: I18n.tr("Huỷ"); onClicked: link.send({ op: "after", name: "" }) }
                    }
                }
                SearchField { id: seek; visible: win.seeking; width: parent.width; placeholder: I18n.tr("Tìm theo tên hoặc địa chỉ"); field.Keys.onEscapePressed: win.leaveSeek() }
            }
            StyledText {
                id: unsaved
                visible: link.unsaved
                height: visible ? implicitHeight : 0
                anchors { left: parent.left; right: parent.right; top: below.bottom; margins: Theme.padding.normal; topMargin: visible ? Theme.padding.normal : 0 }
                wrapMode: Text.Wrap; color: Theme.colors.m3error
                text: I18n.tr("Chưa ghi được danh sách tải xuống ổ đĩa, có thể ổ đã đầy. Đang thử lại; tắt máy lúc này thì thay đổi vừa rồi sẽ mất.")
            }
            ListView {
                id: list
                anchors { left: parent.left; right: parent.right; top: unsaved.bottom; bottom: parent.bottom; margins: Theme.padding.normal }
                clip: true
                spacing: Theme.spacing.small
                boundsBehavior: Flickable.StopAtBounds
                model: win.rows.length
                delegate: GetRow {
                    required property int index
                    width: list.width
                    job: win.rows[index] ?? ({ state: "queued", size: -1, got: 0 })
                    chosen: job.id === win.chosen
                    opened: win.opened !== 0 && job.id === win.opened
                    detail: opened ? win.partDetail : null
                    look: win.look
                    onStyled: l => link.send({ op: "set", style: l })
                    onPicked: { win.chosen = job.id; keys.forceActiveFocus(); if (D.splits(job)) win.openParts(win.opened === job.id ? 0 : job.id); }
                    onAsked: what => win.ask(job, what)
                }
            }
            Column {
                visible: !win.rows.length
                anchors.centerIn: parent
                width: Math.min(420, parent.width - 40)
                spacing: Theme.spacing.normal
                MaterialIcon { anchors.horizontalCenter: parent.horizontalCenter; icon: link.failure ? "error" : "download"; font.pixelSize: 56; color: link.failure ? Theme.colors.m3error : Theme.colors.m3outline }
                StyledText {
                    width: parent.width; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant
                    text: link.failure ? link.failure : !link.ready ? I18n.tr("Đang chuẩn bị…") : win.seeking && seek.text ? I18n.tr("Không có mục nào khớp") : win.view === "all" ? I18n.tr("Dán liên kết bằng Ctrl+V hoặc kéo thả vào đây. Đóng cửa sổ thì vẫn tải tiếp.") : I18n.tr("Không có mục nào")
                }
                StyledText { visible: !link.failure && link.ready && !win.seeking && win.view === "all"; width: parent.width; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant; text: I18n.tr("Nút tải trên trang web: tiện ích đã được đặt sẵn cho Firefox, Edge và Brave. Đóng hẳn trình duyệt rồi mở lại; Edge và Brave hỏi một lần thì bấm bật. Trên video, đưa chuột vào khung hình để thấy nút.") }
                Chip { visible: link.failure !== ""; anchors.horizontalCenter: parent.horizontalCenter; icon: "refresh"; text: I18n.tr("Thử lại"); onClicked: link.restart() }
            }
        }
        Rectangle { visible: drop.containsDrag; anchors.fill: parent; color: "transparent"; border.width: 3; border.color: Theme.colors.m3primary }

        PdfCard {
            open: win.sheet === "add" || win.sheet === "relink"
            title: win.sheet === "relink" ? I18n.tr("Thay liên kết") : I18n.tr("Thêm liên kết")
            accept: win.sheet === "relink" ? I18n.tr("Tải tiếp") : I18n.tr("Tải xuống")
            ready: win.sheet === "add" ? (win.video ? win.found !== null && (!D.listed(win.found) || win.picked.length > 0) : win.torrentTyped || D.addForm(address.text, sum.text).ready) : D.links(address.text).length > 0
            onAccepted: win.finish()
            onClosed: win.leaveSheet()
            DialogField { id: address; width: parent.width; hint: win.sheet === "add" ? I18n.tr("https://, magnet: hoặc đường dẫn .torrent") : "https://"; onAccepted: win.finish(); onEscaped: win.leaveSheet() }
            StyledText {
                visible: win.sheet === "add" && D.links(address.text).length > 1
                text: I18n.tr("%1 liên kết").arg(D.links(address.text).length); size: "small"; color: Theme.colors.m3onSurfaceVariant
            }
            StyledText {
                visible: win.sheet === "relink"; width: parent.width; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Lấy lại liên kết mới của đúng tệp này rồi dán vào. Phần đã tải được giữ và kiểm lại trước khi tải tiếp.")
            }
            GetChoice {
                visible: win.typed.length === 1 && !win.torrentTyped && /^https?:/i.test(win.typed[0])
                title: I18n.tr("Kiểu tải"); choices: [false, true]; value: win.video
                nameOf: v => v ? I18n.tr("Video của trang") : I18n.tr("Tệp"); onChosen: v => win.video = v
            }
            StyledText {
                visible: win.video; width: parent.width; wrapMode: Text.Wrap
                color: win.lookTrouble ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
                text: win.lookTrouble ? I18n.tr(D.troubleText(win.lookTrouble)) : !win.found ? I18n.tr("Đang xem video…") : [win.found.title, D.clock(win.found.seconds > 0 ? Math.round(win.found.seconds) : -1)].filter(x => x).join(" · ")
            }
            GetChoice {
                visible: win.video && ((win.found?.listed ?? false) || (win.whole && win.lookingAt !== ""))
                title: I18n.tr("Liên kết nằm trong danh sách phát"); choices: [false, true]; value: win.whole
                nameOf: v => v ? I18n.tr("Cả danh sách") : I18n.tr("Chỉ video này"); onChosen: v => win.whole = v
            }
            GetEntries { visible: win.video && D.listed(win.found); width: parent.width; entries: win.found?.entries ?? []; picked: win.picked; onChosen: v => win.picked = v }
            GetChoice {
                visible: win.video && win.found !== null
                title: I18n.tr("Chất lượng"); choices: D.qualities(win.found); value: win.quality
                nameOf: v => v === 0 ? I18n.tr("Tốt nhất") : v < 0 ? I18n.tr("Chỉ lấy tiếng") : v + "p"; onChosen: v => win.quality = v
            }
            GetChoice {
                visible: win.video && win.found !== null && win.quality >= 0 && D.subsOf(win.found).length > 0
                title: I18n.tr("Phụ đề"); choices: D.subsOf(win.found); several: win.subs; onChosen: v => win.subs = D.toggled(win.subs, v)
            }
            GetChoice {
                visible: win.video && win.quality >= 0 && win.subs.length > 0
                title: I18n.tr("Đặt phụ đề"); choices: [false, true]; value: win.loose
                nameOf: v => v ? I18n.tr("Tệp .srt riêng") : I18n.tr("Trong video"); onChosen: v => win.loose = v
            }
            GetChoice {
                visible: win.video && win.found !== null && win.quality < 0
                title: I18n.tr("Định dạng tiếng"); choices: D.SOUNDS; value: win.sound; nameOf: v => v || I18n.tr("Giữ nguyên bản gốc"); onChosen: v => win.sound = v
            }
            Chip { visible: win.sheet === "add" && win.typed.length > 0 && !win.torrentTyped; icon: win.more ? "expand_less" : "expand_more"; text: I18n.tr("Tuỳ chọn khác"); onClicked: win.more = !win.more }
            GetChoice {
                visible: win.video && win.more && win.quality >= 0
                title: I18n.tr("Loại tệp video"); choices: D.BOXES; value: win.box; nameOf: v => v || I18n.tr("Tự động"); onChosen: v => win.box = v
            }
            DialogField {
                id: rename
                visible: win.sheet === "add" && win.more && win.typed.length === 1 && !win.torrentTyped && !D.listed(win.found)
                width: parent.width; hint: I18n.tr("Đổi tên tệp (để trống thì giữ tên gốc)")
                onAccepted: win.finish(); onEscaped: win.leaveSheet()
            }
            GetHeaders {
                id: headers
                visible: extras.visible
                width: parent.width; bad: D.headers(text) === null
                hint: "Cookie: a=b\nReferer: https://…"
                onEscaped: win.leaveSheet()
            }
            GetChoice {
                id: extras
                visible: win.sheet === "add" && win.more && !win.torrentTyped && (win.video || (win.typed.length > 0 && win.typed.every(u => /^https?:/i.test(u))))
                title: I18n.tr("Dùng đăng nhập của trình duyệt"); choices: D.LOGINS; value: win.login; nameOf: v => D.LOGIN_NAMES[v] || I18n.tr("Không"); onChosen: v => win.login = v
            }
            DialogField {
                id: sum
                visible: win.sheet === "add" && !win.video && !win.torrentTyped && D.addForm(address.text, text).hashShown
                width: parent.width; bad: D.addForm(address.text, text).badHash
                hint: I18n.tr("Mã SHA-256 hoặc SHA-512 để kiểm (không bắt buộc)")
                onAccepted: win.finish(); onEscaped: win.leaveSheet()
            }
            Chip { visible: win.sheet === "add"; maxWidth: 400; icon: "folder"; text: win.into || link.settings.dir; onClicked: win.pickDir(p => win.into = p) }
        }
        PdfCard {
            open: win.sheet === "tune"
            title: I18n.tr("Cài đặt tải xuống")
            instant: true
            accept: I18n.tr("Xong")
            onAccepted: win.leaveSheet()
            onClosed: win.leaveSheet()
            GetChoice { title: I18n.tr("Giới hạn tốc độ"); choices: D.LIMITS; value: link.settings.limit; nameOf: v => v ? Sys.formatBytes(v) + "/s" : I18n.tr("Không giới hạn"); onChosen: v => link.send({ op: "set", limit: v }) }
            GetChoice { title: I18n.tr("Số tệp tải cùng lúc"); choices: D.ACTIVE; value: link.settings.active; onChosen: v => link.send({ op: "set", active: v }) }
            GetChoice { title: I18n.tr("Số luồng của mỗi tệp"); choices: D.PARTS; value: link.settings.parts; onChosen: v => link.send({ op: "set", parts: v }) }
            Chip { text: I18n.tr("Mạng và phân loại"); onClicked: {
                win.classifyFiles = !!link.settings.classify;
                proxy.text = link.settings.proxy || "";
                github.text = link.settings.github || "";
                hugging.text = link.settings.hugging || "";
                win.sheet = "network";
            } }
            StyledText { text: I18n.tr("Thư mục tải về"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
            Chip { maxWidth: 400; icon: "folder"; text: link.settings.dir; onClicked: win.pickDir(p => link.send({ op: "set", dir: p })) }
            GetChoice { title: I18n.tr("Khi tải xong hết"); choices: D.AFTERS; value: link.after; nameOf: v => win.afterText(v); onChosen: v => link.send({ op: "after", name: v }) }
            GetChoice { title: I18n.tr("Chép liên kết tệp thì tự mở hộp thêm (khi cửa sổ này đang mở)"); choices: [false, true]; value: link.settings.watch === true; nameOf: v => v ? I18n.tr("Bật") : I18n.tr("Tắt"); onChosen: v => link.send({ op: "set", watch: v }) }
            Chip { icon: "share"; text: I18n.tr("Torrent…"); onClicked: win.sheet = "torrent" }
        }
        GetTorrentTune {
            open: win.sheet === "torrent"
            settings: link.settings.torrent ?? ({})
            onChanged: o => link.send({ op: "set", torrent: o })
            onClosed: win.sheet = "tune"
        }
        GetTorrent {
            id: detail
            jobs: link.jobs
            onAsked: o => link.send(o)
            onClosed: { keys.forceActiveFocus(); Qt.callLater(win.offerPick); }
        }
        PdfCard {
            open: win.sheet === "network"
            title: I18n.tr("Mạng và phân loại")
            accept: I18n.tr("Lưu")
            onClosed: win.sheet = "tune"
            onAccepted: {
                link.send({ op: "set", classify: win.classifyFiles, proxy: proxy.text.trim(), github: github.text.trim(), hugging: hugging.text.trim() });
                win.sheet = "tune";
            }
            GetChoice { title: I18n.tr("Xếp thư mục theo loại tệp"); choices: [false, true]; value: win.classifyFiles; nameOf: v => v ? I18n.tr("Bật") : I18n.tr("Tắt"); onChosen: v => win.classifyFiles = v }
            StyledText { text: I18n.tr("Proxy"); size: "small" }
            DialogField { id: proxy; width: parent.width; hint: "socks5://127.0.0.1:1080" }
            StyledText { text: I18n.tr("Máy chủ trung gian GitHub"); size: "small" }
            DialogField { id: github; width: parent.width; hint: "https://…" }
            StyledText { text: I18n.tr("Máy chủ trung gian Hugging Face"); size: "small" }
            DialogField { id: hugging; width: parent.width; hint: "https://…" }
        }
        StyledRect {
            visible: win.note !== ""
            anchors { horizontalCenter: parent.horizontalCenter; bottom: parent.bottom; bottomMargin: Theme.padding.large }
            z: 60
            width: Math.min(parent.width - 40, said.implicitWidth + Theme.padding.large * 2)
            height: said.implicitHeight + Theme.padding.normal * 2
            radius: Theme.rounding.normal
            color: Theme.colors.m3inverseSurface
            StyledText { id: said; anchors.centerIn: parent; width: Math.min(implicitWidth, win.width - 40 - Theme.padding.large * 2); text: win.note; wrapMode: Text.Wrap; color: Theme.colors.m3inverseOnSurface }
        }
    }
}
