import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import Quickshell.Widgets
import Qt.labs.folderlistmodel
import qs.theme
import qs.services
import qs.components
import "../view"
import "../../../lib/viewer.js" as V
import "../../../lib/player.js" as P
import "../../../lib/filebrowser.js" as FB
import "../../../lib/opener.js" as Opener
import "../../../lib/mimeapps.js" as M
import "../../../lib/datefmt.js" as Df
import "../../../lib/proc.js" as Proc
import "../../../lib/playengine.js" as E
import "../../../lib/playconvert.js" as C
import "../../../lib/playlan.js" as L

FloatingWindow {
    id: win

    readonly property var given: E.given(k => Quickshell.env(k))
    readonly property var s: core.s
    readonly property string file: s.path
    property string wanted: ""
    readonly property var list: s.list.map(e => e.path)
    readonly property int index: s.index
    readonly property string kind: P.kindOf(file)
    readonly property bool local: file.startsWith("/")
    readonly property bool video: s.video
    readonly property real length: trouble ? 0 : s.length
    readonly property bool hasNext: index >= 0 && (index + 1 < list.length || (loop === "list" && list.length > 1))
    readonly property bool hasPrev: index > 0 || (loop === "list" && list.length > 1)
    readonly property real volume: s.volume
    readonly property bool muted: s.muted
    readonly property string loop: s.loop
    property var eq: P.loadState("").eq
    property bool restored: false
    property bool direct: false
    property string gathered: ""
    property bool placed: false
    property bool staying: false
    property bool leaving: false
    property string trouble: ""
    property string note: ""
    property bool queueOn: false
    property bool mixed: false
    property var marks: []
    property bool menuOn: false
    property bool pickerOn: false
    property string mime: ""
    property var handlers: []

    property string cover: ""

    readonly property string songTitle: s.title || V.nameOf(file)
    readonly property string artist: s.artist
    readonly property string album: s.album

    visible: !video && (wanted === "" || placed || staying || trouble !== "")
    onVideoChanged: if (video) staying = false
    title: file ? V.nameOf(file) : I18n.tr("Trình phát")
    implicitWidth: 1100
    implicitHeight: 700
    minimumSize: Qt.size(480, 320)
    color: Theme.colors.m3surface
    onClosed: if (!video) leave()

    function paths(model: var): var { const out = []; for (let i = 0; i < model.count; i++) out.push(model.get(i, "filePath")); return out; }
    function say(text: string): void { if (video) core.osd(text); else { note = text; noteTimer.restart(); } }
    function stay(): void { staying = visible && wanted !== ""; }
    function tune(st: var): void {
        core.put("volume", st.volume * 100);
        core.put("mute", st.muted);
        if (st.loop !== "none") core.put(st.loop === "one" ? "loop-file" : "loop-playlist", "inf");
        if (E.chain(eq)) core.run(["af", "set", E.chain(eq)]);
    }
    function openAll(paths: var): void {
        const isSub = p => !P.kindOf(p) && P.isSubs(p), subs = paths.filter(isSub), media = paths.filter(p => !isSub(p));
        if (!media.length) { if (subs.length && file) core.run(["sub-add", subs[0]]); return; }
        remember();
        if (core.gone) { const st = P.loadState(store.text()); opened = false; core.revive(); tune(st); }
        stay();
        trouble = "";
        failed = "";
        placed = false;
        menuOn = false;
        pickerOn = false;
        wanted = media[0];
        mixed = false;
        gathered = media.length > 1 || media[0][0] !== "/" || P.isDisc(media[0]) ? "" : media[0];
        core.load(media, 0);
    }
    function go(delta: int): void { if (delta > 0 ? hasNext : hasPrev) core.run([delta > 0 ? "playlist-next" : "playlist-prev"]); }
    function toggle(): void {
        if (!file || trouble) return;
        if (s.ended) core.seek(0);
        core.put("pause", s.playing);
    }
    function seek(ms: real): void {
        if (!s.seekable) return;
        core.seek(Math.max(0, Math.min(Math.max(0, s.length - 100), ms)));
        bus.moved();

    }
    function setVolume(v: real): void { const to = Math.max(0, Math.min(2, v)); core.put("volume", to * 100); core.put("mute", false); keep.restart(); say(I18n.tr("Âm lượng") + " " + Math.round(to * 100) + "%"); }
    function setMuted(on: bool): void { core.put("mute", on); keep.restart(); say(on ? I18n.tr("Đã tắt tiếng") : I18n.tr("Âm lượng") + " " + Math.round(volume * 100) + "%"); }
    function setRate(r: real): void { core.put("speed", r); say(I18n.tr("Tốc độ") + " " + r + "×"); }
    function setLoop(l: string): void { core.put("loop-file", l === "one" ? "inf" : "no"); core.put("loop-playlist", l === "list" ? "inf" : "no"); keep.restart(); say(loopName(l)); }
    function loopName(l: string): string { return l === "one" ? I18n.tr("Lặp một bài") : l === "list" ? I18n.tr("Lặp cả danh sách") : I18n.tr("Không lặp"); }
    function setEq(e: var): void { eq = P.cleanEq(e); core.run(["af", "set", E.chain(eq)]); keep.restart(); }

    function append(paths: var): void {
        const media = paths.filter(p => p[0] !== "/" || P.kindOf(p) || P.isList(p));
        if (!media.length) return;
        gathered = "";
        if (core.gone || s.idle && list.length === 0) { openAll(media); return; }
        media.forEach(p => core.run(["loadfile", p, "append"]));
        say(I18n.tr("Đã thêm %1 mục").arg(media.length));
    }
    function add(): void {
        FilePicker.pick({ title: I18n.tr("Thêm vào danh sách phát"), multiple: true, start: local ? V.dirOf(file) + "/" : "", filters: [I18n.tr("Video và nhạc") + " | " + P.filters("").join(" ")] }, (p, all) => append(all));
    }
    function addFolder(): void {
        FilePicker.pick({ title: I18n.tr("Thêm cả thư mục"), folder: true, start: local ? V.dirOf(file) + "/" : "" }, p => { if (p) { lister.command = Proc.run(P.treeArgv(p)); lister.rerun(); } });
    }
    RerunProcess { id: lister; stdout: StdioCollector { onStreamFinished: if (!lister.again) win.append(P.tree(text, FB._natural)) } }
    function shuffle(): void { mixed = !mixed; core.shuffle(mixed); say(mixed ? I18n.tr("Đã xáo trộn danh sách") : I18n.tr("Về thứ tự cũ")); }
    function move(from: int, delta: int): void { const a = E.moveArgs(from, delta, list.length); if (a) core.run(a); }
    function drop(i: int): void { if (list.length < 2) wanted = ""; core.run(["playlist-remove", i]); }
    function saveList(): void {
        FilePicker.pick({ title: I18n.tr("Lưu danh sách phát"), save: true, start: (local ? V.dirOf(file) : core.videos) + "/" + I18n.tr("Danh sách phát") + ".m3u8" }, p => { if (!p) return; paper.path = p; paper.dropped = E.unlisted(s.list); paper.setText(E.sheet(s.list)); });
    }
    FileView {
        id: paper
        property int dropped: 0
        blockLoading: true
        printErrors: false
        onSaved: win.say(I18n.tr("Đã lưu vào") + " " + V.nameOf(paper.path) + (dropped ? " · " + I18n.tr("bỏ %1 mục có xuống dòng trong tên").arg(dropped) : ""))
        onSaveFailed: win.say(I18n.tr("Không lưu được danh sách phát"))
    }
    onFileChanged: marks = P.marksOf(P.loadState(store.text()), file)
    function setMarks(list: var): void {
        store.reload();
        store.setText(P.saveState(P.withMarks(P.loadState(store.text()), file, list)));
        marks = list;
    }

    function remember(): void {
        if (!restored || !core.ready) return;
        store.reload();
        let st = P.loadState(store.text());
        st.volume = volume;
        st.muted = muted;
        st.loop = loop;
        st.eq = eq;
        if (local && placed && s.length > 0) st = P.keepPlace(st, file, s.ended ? s.length : core.now(), s.length, Date.now());
        store.setText(P.saveState(st));
    }
    function leave(): void {
        if (leaving) return;
        leaving = true;
        remember();
        Qt.quit();
    }
    function settle(): void {
        if (placed || !opened) return;
        placed = true;
        trouble = "";
        const at = local && s.length > 0 ? P.placeOf(P.loadState(store.text()), file, s.length) : 0;
        if (at > 0) { core.seek(at); say(I18n.tr("Phát tiếp từ") + " " + Df.duration(at / 1000)); }
        bus.moved();
        if (local && kind !== "video") { cover = ""; art.command = P.coverArgv(file, Paths.cacheDir + "/covers"); art.rerun(); }
        else cover = "";
        lookBeside();
    }
    property bool opened: false
    property string failed: ""
    readonly property bool idle: s.idle
    onIdleChanged: if (idle && failed) trouble = failed
    onLengthChanged: if (opened) Qt.callLater(settle)

    function labels(kind: string): var { return s.tracks.filter(t => t.kind === kind).map((t, i) => ({ label: P.trackLabel(t.lang, t.title || V.nameOf(t.file), i), value: t.id, on: t.on })); }
    function cycle(kind: string, what: string): void {
        const rows = labels(kind);
        if (kind === "audio" && rows.length < 2) return;
        const all = kind === "sub" ? [{ label: I18n.tr("Tắt"), value: "no" }].concat(rows) : rows;
        const to = all[(all.findIndex(r => r.on) + (kind === "sub" && !rows.some(r => r.on) ? 2 : 1)) % all.length];
        core.put(kind === "sub" ? "sid" : "aid", to.value);
        say(what + ": " + to.label);
    }
    function groups(): var {
        const subs = labels("sub");
        return [
            { kind: "audio", title: I18n.tr("Rãnh tiếng"), width: 210, rows: labels("audio") },
            { kind: "subs", title: I18n.tr("Phụ đề"), width: 250, rows: [{ label: I18n.tr("Tắt"), value: "no", on: !subs.some(r => r.on) }].concat(subs).concat([{ label: I18n.tr("Chọn tệp phụ đề…"), value: null, icon: "folder_open" }]) },
            { kind: "rate", title: I18n.tr("Tốc độ"), width: 110, rows: P.SPEEDS.map(x => ({ label: x + "×", value: x, on: Math.abs(s.rate - x) < 0.001 })) }
        ];
    }
    function fromMenu(group: string, value: var): void {
        if (group === "audio") core.put("aid", value);
        else if (group === "rate") setRate(value);
        else if (value === null) { menuOn = false; chooseSubs(); }
        else core.put("sid", value);
    }

    function choose(): void {
        FilePicker.pick({ title: I18n.tr("Chọn video hoặc nhạc"), start: local ? V.dirOf(file) + "/" : "", filters: [I18n.tr("Video và nhạc") + " | " + P.filters("").join(" ")] }, p => { if (p) openAll([p]); });
    }
    function chooseSubs(): void {
        FilePicker.pick({ title: I18n.tr("Chọn tệp phụ đề…"), start: local ? V.dirOf(file) + "/" : "", filters: [I18n.tr("Phụ đề") + " | " + P.subFilters().join(" ")] }, p => { if (p) core.run(["sub-add", p]); });
    }
    function openWith(): void {
        if (!local) return;
        menuOn = false;
        pickerOn = !pickerOn;
        if (pickerOn) { probe.command = V.infoArgv(file); probe.rerun(); }
    }
    function trash(): void {
        if (!local || trasher.running) return;
        trasher.target = file;
        trasher.command = V.trashArgv(file);
        trasher.running = true;
    }
    function stop(): void { core.put("pause", true); core.seek(0); bus.moved(); }
    function openAddress(text: string): bool {
        const a = E.address(text), share = L.shareArgv(a);
        if (share) { sharing.command = share; sharing.rerun(); say(I18n.tr("Đang nối tới máy chủ…")); }
        else if (a) openAll([a]);
        return a !== "";
    }
    function record(): void {
        if (s.recording) { core.put("stream-record", ""); say(I18n.tr("Đã lưu vào") + " " + V.nameOf(s.recording)); return; }
        const to = core.videos + "/" + C.stamped(I18n.tr("Bản ghi"), new Date()) + ".mkv";
        core.put("stream-record", to);
        say(I18n.tr("Đang ghi vào") + " " + V.nameOf(to));
    }
    function crop(how: string): void {
        if (how !== "auto") { core.put("video-crop", E.cropOf(how, s.width, s.height)); return; }
        if (!local) return;
        edges.command = Proc.run(E.edgesArgv(file, core.now() / 1000));
        edges.rerun();
    }
    function heed(verb: string, arg: string): void {
        if (verb === "open") choose();
        else if (verb === "subs") chooseSubs();
        else if (verb === "tools") tools.show(arg);
        else if (verb === "shuffle") shuffle();
        else if (verb === "jump") tools.show("jump");
        else if (verb === "with") tools.show("with");
        else if (verb === "paste") { if (!openAddress(Quickshell.clipboardText)) say(I18n.tr("Clipboard không có địa chỉ mở được")); }
        else if (verb === "folder") { if (local) Quickshell.execDetached(Opener.dirArgv(V.dirOf(file))); }
        else if (verb === "trash") trash();
        else if (verb === "record") record();
        else if (verb === "crop") crop(arg);
        else if (verb === "speed") setRate(P.speedStep(s.rate, Number(arg)));
        else if (verb === "loop") setLoop(P.nextLoop(loop));
        else if (verb === "passthrough") { direct = !direct; core.put("audio-spdif", direct ? "ac3,eac3,dts,dts-hd,truehd" : ""); say(direct ? I18n.tr("Truyền thẳng Dolby, DTS") : I18n.tr("Giải mã trên máy")); }
        else if (verb === "escape") { if (s.full) core.put("fullscreen", false); else leave(); }
        else if (verb === "quit") leave();
    }
    function obey(m: var): void {
        if (m.do === "play") { if (!s.playing) toggle(); }
        else if (m.do === "pause") core.put("pause", true);
        else if (m.do === "toggle") toggle();
        else if (m.do === "stop") stop();
        else if (m.do === "next") go(1);
        else if (m.do === "prev") go(-1);
        else if (m.do === "seek") seek(m.to);
        else if (m.do === "volume") setVolume(m.to);
        else if (m.do === "rate") setRate(m.to);
        else if (m.do === "loop") setLoop(m.to);
        else if (m.do === "open") openAll([m.to]);
        else if (m.do === "raise") raiser.running = true;
        else if (m.do === "quit") leave();
    }

    Component.onCompleted: {
        const st = P.loadState(store.text());
        eq = st.eq;
        tune(st);
        restored = true;
        if (given.length === 1 && L.shareArgv(given[0])) { wanted = given[0]; openAddress(given[0]); }
        else if (given.length) openAll(given);
        else if (Number(Quickshell.env("SELL_APP_ARGC")) > 0) { trouble = I18n.tr("Địa chỉ này không mở được"); placed = true; }
    }

    Engine {
        id: core
        onAsked: (verb, arg) => win.heed(verb, arg)
        onOpened: { win.stay(); win.opened = true; win.failed = ""; win.placed = false; Qt.callLater(win.settle); }
        onFinished: (reason, error) => {
            if (win.leaving) return;
            win.remember();
            win.opened = false;
            if (reason !== "error") return;
            console.warn("player:", error);
            checker.text = error;
            checker.target = win.wanted && !win.placed ? win.wanted : win.file;
            checker.command = ["test", "-e", checker.target];
            checker.rerun();
        }
        onDied: why => { if (win.leaving) return; if (!why) win.leave(); else { win.trouble = why; win.placed = true; } }
    }
    PlayerTools {
        id: tools
        engine: core
        eq: win.eq
        handlers: win.handlers
        marks: win.marks
        mixed: win.mixed
        onMarksAsked: list => win.setMarks(list)
        onQueueAsked: (what, a, b) => win.queueAsk(what, a, b)
        onEqAsked: e => win.setEq(e)
        onAddressAsked: text => { if (win.openAddress(text)) tools.visible = false; else tools.problem = I18n.tr("Địa chỉ này không mở được"); }
        onFileAsked: { tools.visible = false; win.choose(); }
        onJumpAsked: ms => { win.seek(ms); tools.visible = false; }
        onSectionChanged: if (section === "with" && win.local) { probe.command = V.infoArgv(win.file); probe.rerun(); }
        onAppAsked: id => { const a = V.launchArgv(id, win.file, I18n.tr("Không mở được bằng ứng dụng này")); if (a) { core.put("pause", true); Quickshell.execDetached(a); } tools.visible = false; }
    }
    function queueAsk(what: string, a: var, b: var): void {
        if (what === "pick") core.put("playlist-pos", a);
        else if (what === "drop") drop(a);
        else if (what === "move") move(a, b);
        else if (what === "append") append(a);
        else if (what === "add") add();
        else if (what === "folder") addFolder();
        else if (what === "shuffle") shuffle();
        else if (what === "save") saveList();
        else if (what === "clear") core.run(["playlist-clear"]);
    }
    RerunProcess {
        id: sharing
        stdout: StdioCollector { id: shared }
        onExited: code => { if (again) return; if (code === 0) win.openAll([shared.text.trim()]); else { win.trouble = I18n.tr("Không mở được thư mục chia sẻ. Cần gói gvfs-smb; thư mục có mật khẩu thì nối trước ở Ổ mạng"); win.placed = true; } }
    }
    RerunProcess {
        id: edges
        stderr: StdioCollector { onStreamFinished: { const c = E.blackEdges(text); if (!edges.again && c) core.put("video-crop", c); } }
    }
    MprisLink {
        id: bus
        wanted: win.wanted !== ""
        position: () => core.now()
        info: ({ playing: win.s.playing, loaded: win.file !== "" && !win.trouble, stopped: win.s.idle, uri: win.local ? V.uriOf(win.file) : win.file, title: win.songTitle, artist: win.artist, album: win.album, art: V.uriOf(win.cover), length: win.length, rate: win.s.rate, volume: win.muted ? 0 : Math.min(1, win.volume), loop: win.loop, next: win.hasNext, prev: win.hasPrev, seekable: win.s.seekable })
        onAsked: m => win.obey(m)
    }

    FileView { id: store; path: Paths.stateDir + "/player.json"; blockAllReads: true; blockWrites: true; atomicWrites: true; printErrors: false }
    Timer { id: keep; interval: 800; onTriggered: win.remember() }
    Timer { interval: 15000; repeat: true; running: win.s.playing; onTriggered: win.remember() }

    FolderListModel {
        id: folder
        folder: win.gathered ? V.uriOf(V.dirOf(win.gathered)) : ""
        nameFilters: P.filters(P.kindOf(win.gathered))
        caseSensitive: false
        showDirs: false
        showHidden: V.nameOf(win.gathered).startsWith(".")
        onStatusChanged: Qt.callLater(win.lookBeside)
        onCountChanged: Qt.callLater(win.lookBeside)
    }
    function lookBeside(): void {
        if (!gathered || !placed || file !== gathered || folder.status !== FolderListModel.Ready || folder.folder.toString() !== V.uriOf(V.dirOf(gathered))) return;
        const all = paths(folder).sort((a, b) => FB._natural(V.nameOf(a), V.nameOf(b))), at = all.indexOf(gathered);
        gathered = "";
        if (at >= 0) core.around(all.slice(0, at), all.slice(at + 1));
    }
    RerunProcess { id: art; stdout: StdioCollector { onStreamFinished: if (!art.again && win.kind !== "video") win.cover = text.trim() } }
    RerunProcess {
        id: checker
        property string text: ""
        property string target: ""
        onExited: r => {
            if (again) return;
            const why = /audio output/.test(text) ? I18n.tr("Không mở được thiết bị phát âm thanh") : r !== 0 && target.startsWith("/") ? I18n.tr("Không tìm thấy tệp") : target.startsWith("/") ? I18n.tr("Tệp hỏng hoặc định dạng không được hỗ trợ") : I18n.tr("Không mở được địa chỉ") + ": " + text;
            win.failed = why;
            if (win.s.list.length < 2 || win.s.idle) win.trouble = why;
            else win.say(V.nameOf(target) + ": " + why);
        }
    }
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
        id: trasher
        property string target: ""
        stderr: StdioCollector { id: trashErr }
        onExited: code => {
            if (code !== 0) { win.say(I18n.tr("Không bỏ được vào thùng rác") + ": " + trashErr.text.trim().split("\n").pop()); return; }
            win.say(I18n.tr("Đã bỏ vào thùng rác"));
            const at = win.list.indexOf(target);
            if (at >= 0) core.run(["playlist-remove", at]);
            if (win.list.length < 2) win.wanted = "";
        }
    }
    Process {
        id: raiser
        command: Proc.run(["niri", "msg", "--json", "windows"])
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const w = JSON.parse(text).find(x => x.pid === (win.video ? core.pid : Quickshell.processId));
                    if (w) Quickshell.execDetached(["niri", "msg", "action", "focus-window", "--id", String(w.id)]);
                } catch (e) { console.warn("niri:", e); }
            }
        }
    }
    IpcHandler {
        target: "player"
        function take(path: string): string {
            if (win.leaving || win.video || P.kindOf(path) !== "music" || path[0] !== "/") return "no";
            win.openAll([path]);
            raiser.running = true;
            return "ok";
        }
        function add(path: string): string {
            if (win.leaving || path[0] !== "/") return "no";
            if (!P.kindOf(path)) return "ok";
            win.gathered = "";
            if (core.gone) win.openAll([path]);
            else core.run(["loadfile", path, "append"]);
            return "ok";
        }
        function queue(what: string, args: string): string { const o = JSON.parse(args || "{}"); win.queueAsk(what, o.a, o.b); return "ok"; }
        function ask(verb: string, arg: string): string { win.heed(verb, arg); return "ok"; }
        function run(line: string): string { const m = P.busCommand(line); if (!m) return "no"; win.obey(m); return "ok"; }
        function state(): string {
            return JSON.stringify({ file: win.file, index: win.index, count: win.list.length, list: win.s.list.map(e => e.path), mixed: win.mixed, marks: win.marks, playing: win.s.playing, position: Math.round(core.now()), length: win.length, rate: win.s.rate, volume: win.volume, muted: win.muted, loop: win.loop, video: win.video, tracks: win.s.tracks, full: win.s.full, recording: win.s.recording, cover: win.cover, title: win.songTitle, artist: win.artist, trouble: win.trouble, note: win.note, shown: win.visible, tools: tools.visible ? tools.section : "", eq: win.eq });
        }
    }
    Timer { id: noteTimer; interval: 2200; onTriggered: win.note = "" }

    Item {
        id: keys
        anchors.fill: parent
        focus: true
        FocusKeeper {}
        Keys.onPressed: e => {
            const ctrl = e.modifiers & Qt.ControlModifier, shift = e.modifiers & Qt.ShiftModifier, k = e.key;
            if (k === Qt.Key_Escape) { if (win.menuOn || win.pickerOn) { win.menuOn = false; win.pickerOn = false; } else if (win.fullscreen) win.fullscreen = false; else win.leave(); }
            else if (k === Qt.Key_Q || (ctrl && k === Qt.Key_W)) win.leave();
            else if (ctrl && k === Qt.Key_O) win.choose();
            else if (k === Qt.Key_Space || k === Qt.Key_K) win.toggle();
            else if (k === Qt.Key_Left || k === Qt.Key_Right) win.seek(core.now() + (k === Qt.Key_Left ? -1 : 1) * (ctrl ? 60000 : shift ? 1000 : 5000));
            else if (k === Qt.Key_Up || k === Qt.Key_Down) win.setVolume(win.volume + (k === Qt.Key_Up ? 0.05 : -0.05));
            else if (k === Qt.Key_M) win.setMuted(!win.muted);
            else if (k === Qt.Key_F || k === Qt.Key_F11) win.fullscreen = !win.fullscreen;
            else if ((k === Qt.Key_N && !ctrl) || k === Qt.Key_PageDown) win.go(1);
            else if (k === Qt.Key_P || k === Qt.Key_PageUp) win.go(-1);
            else if (k === Qt.Key_Home) win.seek(0);
            else if (k >= Qt.Key_0 && k <= Qt.Key_9 && !ctrl) win.seek(win.s.length * (k - Qt.Key_0) / 10);
            else if (k === Qt.Key_BracketLeft || k === Qt.Key_BracketRight) win.setRate(P.speedStep(win.s.rate, k === Qt.Key_BracketRight ? 1 : -1));
            else if (k === Qt.Key_Backspace) win.setRate(1);
            else if (k === Qt.Key_S) win.cycle("sub", I18n.tr("Phụ đề"));
            else if (k === Qt.Key_A) win.cycle("audio", I18n.tr("Rãnh tiếng"));
            else if (k === Qt.Key_Z) core.run(shift ? ["set", "sub-delay", "0"] : ["add", "sub-delay", "-0.1"]);
            else if (k === Qt.Key_X) core.run(["add", "sub-delay", "0.1"]);
            else if (k === Qt.Key_H) win.shuffle();
            else if (k === Qt.Key_L) win.queueOn = !win.queueOn;
            else if (k === Qt.Key_R) win.setLoop(P.nextLoop(win.loop));
            else if (k === Qt.Key_T) { win.pickerOn = false; win.menuOn = !win.menuOn; }
            else if (k === Qt.Key_O && shift) win.openWith();
            else if (k === Qt.Key_O) Quickshell.execDetached(Opener.dirArgv(V.dirOf(win.file)));
            else if (k === Qt.Key_Delete) win.trash();
            else if (ctrl && k === Qt.Key_N) tools.show("open");
            else if (ctrl && k === Qt.Key_E) tools.show("sound");
            else if (ctrl && k === Qt.Key_J) tools.show("jump");
            else if (ctrl && k === Qt.Key_V) win.heed("paste", "");
            else if (ctrl && k === Qt.Key_B) tools.show("marks");
            else if (ctrl && k === Qt.Key_I) tools.show("info");
            else return;
            e.accepted = true;
        }

        MouseArea {
            anchors.fill: parent
            hoverEnabled: true
            onClicked: { if (win.menuOn || win.pickerOn) { win.menuOn = false; win.pickerOn = false; } }
            onWheel: w => win.setVolume(win.volume + (w.angleDelta.y > 0 ? 0.05 : -0.05))
        }
        DropArea {
            anchors.fill: parent
            onDropped: d => { const p = P.dropped(d.urls); if (p.length) { win.openAll(p); d.accept(Qt.CopyAction); } }
        }

        Column {
            anchors.centerIn: parent
            visible: win.wanted === "" && win.file === "" && win.trouble === ""
            spacing: Theme.spacing.large
            MaterialIcon { anchors.horizontalCenter: parent.horizontalCenter; icon: "play_circle"; font.pixelSize: 72; color: Theme.colors.m3outline }
            Chip { anchors.horizontalCenter: parent.horizontalCenter; icon: "folder_open"; text: I18n.tr("Chọn video hoặc nhạc"); onClicked: win.choose() }
            Chip { anchors.horizontalCenter: parent.horizontalCenter; icon: "public"; text: I18n.tr("Địa chỉ mạng, đĩa, máy trong mạng…"); onClicked: tools.show("open") }
        }
        Column {
            anchors { horizontalCenter: parent.horizontalCenter; verticalCenter: parent.verticalCenter; verticalCenterOffset: -bar.height / 2 }
            width: parent.width - Theme.spacing.large * 4
            visible: win.trouble !== ""
            spacing: Theme.spacing.normal
            MaterialIcon { anchors.horizontalCenter: parent.horizontalCenter; icon: "error"; font.pixelSize: 56; color: Theme.colors.m3error }
            StyledText { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: V.nameOf(win.file); elide: Text.ElideMiddle }
            StyledText { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: win.trouble; wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant }
        }
        Column {
            id: song
            anchors { horizontalCenter: parent.horizontalCenter; verticalCenter: parent.verticalCenter; verticalCenterOffset: -bar.height / 2 }
            width: Math.min(560, parent.width - Theme.spacing.large * 4)
            visible: win.file !== "" && !win.video && win.trouble === "" && (win.placed || win.staying)
            spacing: Theme.spacing.normal
            ClippingRectangle {
                id: frame
                readonly property real side: Math.max(96, Math.min(320, keys.height - bar.height - 190))
                anchors.horizontalCenter: parent.horizontalCenter
                width: side
                height: side
                radius: Theme.rounding.normal
                color: Theme.colors.m3surfaceContainerHigh
                MaterialIcon { anchors.centerIn: parent; visible: picture.status !== Image.Ready; icon: "music_note"; font.pixelSize: Math.round(frame.side / 2.5); color: Theme.colors.m3outline }
                Image { id: picture; anchors.fill: parent; source: V.uriOf(win.cover); sourceSize: Qt.size(640, 640); fillMode: Image.PreserveAspectFit; asynchronous: true; cache: false }
            }
            StyledText { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: win.songTitle; size: "larger"; font.weight: Font.DemiBold; elide: Text.ElideRight }
            StyledText { width: parent.width; visible: text !== ""; horizontalAlignment: Text.AlignHCenter; text: [win.artist, win.album].filter(s => s).join(" · "); color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideRight }
        }

        QueuePanel {
            visible: win.queueOn && win.list.length > 0
            anchors { right: parent.right; top: parent.top; bottom: bar.top; margins: Theme.spacing.large }
            width: Math.min(320, parent.width * 0.5)
            entries: win.s.list
            current: win.index
            mixed: win.mixed
            onPicked: i => win.queueAsk("pick", i, null)
            onDropped: i => win.queueAsk("drop", i, null)
            onMoved: (from, delta) => win.queueAsk("move", from, delta)
            onAdded: paths => win.queueAsk("append", paths, null)
            onAdding: win.add()
            onAddingFolder: win.addFolder()
            onShuffling: win.shuffle()
            onSaving: win.saveList()
            onClearing: win.queueAsk("clear", null, null)
        }
        TrackMenu {
            visible: win.menuOn
            anchors { horizontalCenter: parent.horizontalCenter; bottom: bar.top; bottomMargin: Theme.spacing.normal }
            maxWidth: parent.width - Theme.spacing.large * 2
            maxHeight: bar.y - Theme.spacing.large * 2
            groups: win.menuOn ? win.groups() : []
            onPicked: (kind, value) => win.fromMenu(kind, value)
        }
        OpenWithList {
            visible: win.pickerOn && win.mime !== ""
            self: "dev.hoangducdt.sell.play"
            anchors { horizontalCenter: parent.horizontalCenter; bottom: bar.top; bottomMargin: Theme.spacing.normal }
            handlers: win.handlers
            onPicked: id => {
                win.pickerOn = false;
                const a = V.launchArgv(id, win.file, I18n.tr("Không mở được bằng ứng dụng này"));
                if (a) { core.put("pause", true); Quickshell.execDetached(a); }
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

        StyledRect {
            id: bar
            visible: win.file !== ""
            anchors { horizontalCenter: parent.horizontalCenter; bottom: parent.bottom; bottomMargin: Theme.spacing.large }
            width: Math.min(820, parent.width - Theme.spacing.large * 2)
            height: rows.implicitHeight + Theme.padding.normal * 2
            radius: Theme.rounding.large
            color: Theme.colors.m3surfaceContainer
            HoverHandler { id: barHover }
            MouseArea { anchors.fill: parent; onWheel: w => win.setVolume(win.volume + (w.angleDelta.y > 0 ? 0.05 : -0.05)) }
            ColumnLayout {
                id: rows
                anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; margins: Theme.padding.large }
                spacing: Theme.spacing.small
                SeekRow { id: times; Layout.fillWidth: true; position: core.position; length: win.length; seekable: win.s.seekable; onSought: ms => win.seek(ms) }
                RowLayout {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    IconButton { icon: win.muted || win.volume === 0 ? "volume_off" : win.volume < 0.5 ? "volume_down" : "volume_up"; tooltip: I18n.tr("Tắt tiếng"); onClicked: win.setMuted(!win.muted) }
                    StyledSlider {
                        visible: rows.width >= 480
                        Layout.preferredWidth: 96
                        focusPolicy: Qt.NoFocus
                        value: win.muted ? 0 : win.volume
                        to: 2
                        onMoved: { core.put("volume", value * 100); core.put("mute", false); keep.restart(); }
                    }
                    Item { Layout.fillWidth: true }
                    IconButton { icon: "skip_previous"; tooltip: I18n.tr("Bài trước"); disabled: !win.hasPrev; onClicked: win.go(-1) }
                    IconButton { icon: win.s.playing ? "pause" : "play_arrow"; type: "tonal"; iconSize: 28; tooltip: win.s.playing ? I18n.tr("Tạm dừng") : I18n.tr("Phát"); onClicked: win.toggle() }
                    IconButton { icon: "skip_next"; tooltip: I18n.tr("Bài sau"); disabled: !win.hasNext; onClicked: win.go(1) }
                    Item { Layout.fillWidth: true }
                    IconButton { icon: win.loop === "one" ? "repeat_one" : "repeat"; toggled: win.loop !== "none"; tooltip: win.loopName(win.loop); onClicked: win.setLoop(P.nextLoop(win.loop)) }
                    IconButton { visible: rows.width >= 560 && win.list.length > 1; icon: "shuffle"; toggled: win.mixed; tooltip: win.mixed ? I18n.tr("Về thứ tự cũ") : I18n.tr("Xáo trộn danh sách"); onClicked: win.shuffle() }
                    IconButton { icon: "tune"; toggled: win.menuOn; tooltip: I18n.tr("Tiếng, phụ đề, tốc độ"); onClicked: { win.pickerOn = false; win.menuOn = !win.menuOn; } }
                    IconButton { icon: "equalizer"; toggled: E.chain(win.eq) !== ""; tooltip: I18n.tr("Bộ chỉnh âm…"); onClicked: tools.show("sound") }
                    IconButton { icon: "more_horiz"; tooltip: I18n.tr("Địa chỉ mạng, đĩa, máy trong mạng…"); onClicked: tools.show("open") }
                    IconButton { icon: "queue_music"; toggled: win.queueOn; tooltip: I18n.tr("Danh sách phát"); onClicked: win.queueOn = !win.queueOn }
                    IconButton { visible: rows.width >= 420; icon: "open_in_new"; toggled: win.pickerOn; tooltip: I18n.tr("Mở bằng ứng dụng khác"); onClicked: win.openWith() }
                    IconButton { icon: win.fullscreen ? "fullscreen_exit" : "fullscreen"; tooltip: I18n.tr("Toàn màn hình"); onClicked: win.fullscreen = !win.fullscreen }
                }
            }
        }
    }
}
