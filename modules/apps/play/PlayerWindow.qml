import QtQuick
import QtQuick.Layouts
import QtMultimedia
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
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

FloatingWindow {
    id: win

    readonly property var given: V.args(k => Quickshell.env(k))
    property var chosen: given.length > 1 ? given : []
    property string file: ""
    property var beside: []
    readonly property var list: chosen.length ? chosen : beside.length ? beside : file ? [file] : []
    readonly property int index: list.indexOf(file)
    readonly property string kind: P.kindOf(file)
    readonly property bool video: player.hasVideo
    readonly property real length: trouble ? 0 : player.duration
    readonly property bool hasNext: index >= 0 && (index + 1 < list.length || (loop === "list" && list.length > 1))
    readonly property bool hasPrev: index > 0 || (loop === "list" && list.length > 1)

    property real volume: 1
    property bool muted: false
    property string loop: "none"
    property bool placed: false
    property bool leaving: false
    property string trouble: ""
    property string note: ""
    property bool queueOn: false
    property bool menuOn: false
    property bool pickerOn: false
    property string mime: ""
    property var handlers: []

    property var subFiles: []
    property var cues: []
    property string subPath: ""
    property int subDelay: 0
    property string cover: ""

    readonly property string metaTitle: player.metaData.stringValue(MediaMetaData.Title)
    readonly property string songTitle: metaTitle || V.nameOf(file)
    readonly property string artist: player.metaData.stringValue(MediaMetaData.ContributingArtist) || player.metaData.stringValue(MediaMetaData.AlbumArtist) || player.metaData.stringValue(MediaMetaData.Author)
    readonly property string album: player.metaData.stringValue(MediaMetaData.AlbumTitle)

    title: file ? V.nameOf(file) : I18n.tr("Trình phát")
    implicitWidth: 1100
    implicitHeight: 700
    minimumSize: Qt.size(480, 320)
    color: video ? "black" : Theme.colors.m3surface
    onClosed: leave()

    function paths(model: var): var { const out = []; for (let i = 0; i < model.count; i++) out.push(model.get(i, "filePath")); return out; }
    function say(text: string): void { note = text; noteTimer.restart(); }
    function show(path: string): void {
        if (!path) return;
        remember();
        const same = path === file;
        placed = false;
        trouble = "";
        cues = [];
        subPath = "";
        subDelay = 0;
        cover = "";
        pickerOn = false;
        menuOn = false;
        mime = "";
        file = path;
        if (same) player.source = "";
        player.source = V.uriOf(path);
        player.play();
        if (kind !== "video") { art.command = P.coverArgv(path, Paths.cacheDir + "/covers"); art.rerun(); }
        findSubs();
    }
    function openAll(paths: var): void {
        const subs = paths.filter(p => !P.kindOf(p) && P.subsKind(p).match(/^(srt|vtt|ass|ssa)$/));
        const media = paths.filter(p => subs.indexOf(p) < 0);
        if (media.length) { chosen = media.length > 1 ? media : []; show(media[0]); }
        else if (subs.length && file) useSubs(subs[0]);
    }
    function go(delta: int): void {
        if (delta > 0 ? hasNext : hasPrev) show(list[V.step(index, delta, list.length)]);
    }
    function toggle(): void {
        if (!file || trouble) return;
        if (player.playing) player.pause();
        else { if (player.mediaStatus === MediaPlayer.EndOfMedia) player.setPosition(0); player.play(); }
    }
    function seek(ms: real): void {
        if (!player.seekable) return;
        player.setPosition(Math.max(0, Math.min(Math.max(0, player.duration - 100), ms)));
        bus.moved();
        wake();
    }
    function setVolume(v: real): void { volume = Math.max(0, Math.min(1, v)); muted = false; keep.restart(); say(I18n.tr("Âm lượng") + " " + Math.round(volume * 100) + "%"); }
    function setMuted(on: bool): void { muted = on; keep.restart(); say(on ? I18n.tr("Đã tắt tiếng") : I18n.tr("Âm lượng") + " " + Math.round(volume * 100) + "%"); }
    function setRate(r: real): void { player.playbackRate = r; say(I18n.tr("Tốc độ") + " " + r + "×"); }
    function setLoop(l: string): void { loop = l; keep.restart(); say(loopName(l)); }
    function loopName(l: string): string { return l === "one" ? I18n.tr("Lặp một bài") : l === "list" ? I18n.tr("Lặp cả danh sách") : I18n.tr("Không lặp"); }
    function wake(): void { idle.restart(); }

    function remember(): void {
        store.reload();
        let s = P.loadState(store.text());
        s.volume = volume;
        s.muted = muted;
        s.loop = loop;
        if (file && placed && player.duration > 0) s = P.keepPlace(s, file, player.mediaStatus === MediaPlayer.EndOfMedia ? player.duration : player.position, player.duration, Date.now());
        store.setText(P.saveState(s));
    }
    function leave(): void {
        if (leaving) return;
        leaving = true;
        remember();
        Qt.quit();
    }
    function loaded(): void {
        if (placed || !(player.duration > 0)) return;
        placed = true;
        const at = P.placeOf(P.loadState(store.text()), file, player.duration);
        if (at > 0) { player.setPosition(at); bus.moved(); say(I18n.tr("Phát tiếp từ") + " " + Df.duration(at / 1000)); }
        if (!subPath) fitTrack();
    }
    function ended(): void {
        const to = P.follow(index, list.length, loop);
        remember();
        if (to < 0) { wake(); return; }
        if (to === index) { player.setPosition(0); player.play(); bus.moved(); }
        else show(list[to]);
    }

    function useSubs(path: string): void {
        player.activeSubtitleTrack = -1;
        cues = [];
        subPath = path;
        if (!path) return;
        subs.command = P.subsArgv(path, I18n.lang);
        subs.rerun();
    }
    function findSubs(): void {
        subFiles = P.subsFor(file, subFolder.status === FolderListModel.Ready ? paths(subFolder) : []);
        if (subFiles.length && !subPath && cues.length === 0) useSubs(subFiles[0].path);
    }
    function fitTrack(): void {
        const names = { vi: "Vietnamese", en: "English", zh: "Chinese" };
        const i = player.subtitleTracks.findIndex(t => t.stringValue(MediaMetaData.Language) === names[I18n.lang]);
        player.activeSubtitleTrack = i;
    }
    function labels(tracks: var): var { return tracks.map((t, i) => ({ label: P.trackLabel(I18n.tr(P.langKey(t.stringValue(MediaMetaData.Language))), t.stringValue(MediaMetaData.Title), i), value: i })); }
    function cycleSubs(): void {
        const all = [""].concat(player.subtitleTracks.map((t, i) => i), subFiles.map(s => s.path));
        const now = subPath || (player.activeSubtitleTrack >= 0 ? player.activeSubtitleTrack : "");
        pickSubs(all[(all.indexOf(now) + 1) % all.length]);
        const row = groups()[1].rows.find(r => r.on);
        say(I18n.tr("Phụ đề") + ": " + (row ? row.label : ""));
    }
    function pickSubs(v: var): void {
        if (typeof v === "number") { useSubs(""); player.activeSubtitleTrack = v; }
        else useSubs(v);
    }
    function cycleAudio(): void {
        const n = player.audioTracks.length;
        if (n < 2) return;
        player.activeAudioTrack = (player.activeAudioTrack + 1) % n;
        say(I18n.tr("Rãnh tiếng") + ": " + labels(player.audioTracks)[player.activeAudioTrack].label);
    }
    function delaySubs(ms: int): void { subDelay = ms === 0 ? 0 : subDelay + ms; say(I18n.tr("Phụ đề") + " " + (subDelay > 0 ? "+" : "") + (subDelay / 1000).toFixed(1) + " s"); }
    function groups(): var {
        const own = player.activeSubtitleTrack;
        return [
            { kind: "audio", title: I18n.tr("Rãnh tiếng"), width: 210, rows: labels(player.audioTracks).map(r => Object.assign(r, { on: r.value === player.activeAudioTrack })) },
            { kind: "subs", title: I18n.tr("Phụ đề"), width: 250, rows: [{ label: I18n.tr("Tắt"), value: "", on: !subPath && own < 0 }]
                .concat(labels(player.subtitleTracks).map(r => Object.assign(r, { on: !subPath && r.value === own })))
                .concat(subFiles.map(s => ({ label: s.label, value: s.path, on: s.path === subPath })))
                .concat(subPath && !subFiles.some(s => s.path === subPath) ? [{ label: V.nameOf(subPath), value: subPath, on: true }] : [])
                .concat([{ label: I18n.tr("Chọn tệp phụ đề…"), value: null, icon: "folder_open" }]) },
            { kind: "rate", title: I18n.tr("Tốc độ"), width: 110, rows: P.SPEEDS.map(s => ({ label: s + "×", value: s, on: Math.abs(player.playbackRate - s) < 0.001 })) }
        ];
    }
    function fromMenu(group: string, value: var): void {
        if (group === "audio") player.activeAudioTrack = value;
        else if (group === "rate") setRate(value);
        else if (value === null) { menuOn = false; chooseSubs(); }
        else pickSubs(value);
    }

    function choose(): void {
        FilePicker.pick({ title: I18n.tr("Chọn video hoặc nhạc"), start: file ? V.dirOf(file) + "/" : "", filters: [I18n.tr("Video và nhạc") + " | " + P.filters("").join(" ")] }, p => { if (p) openAll([p]); });
    }
    function chooseSubs(): void {
        FilePicker.pick({ title: I18n.tr("Chọn tệp phụ đề…"), start: V.dirOf(file) + "/", filters: [I18n.tr("Phụ đề") + " | " + P.subFilters().join(" ")] }, p => { if (p) useSubs(p); });
    }
    function openWith(): void {
        if (!file) return;
        menuOn = false;
        pickerOn = !pickerOn;
        if (pickerOn) { probe.command = V.infoArgv(file); probe.rerun(); }
    }
    function trash(): void {
        if (!file || trasher.running) return;
        const other = list.length > 1 ? list[V.step(index, index === list.length - 1 ? -1 : 1, list.length)] : "";
        trasher.target = file;
        trasher.next = other;
        trasher.command = V.trashArgv(file);
        trasher.running = true;
    }
    function stop(): void { player.stop(); bus.moved(); wake(); }
    function obey(m: var): void {
        if (m.do === "play") { if (!player.playing) toggle(); }
        else if (m.do === "pause") player.pause();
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
        const s = P.loadState(store.text());
        volume = s.volume;
        muted = s.muted;
        loop = s.loop;
        if (given.length) openAll(given);
    }

    MediaPlayer {
        id: player
        videoOutput: output
        audioOutput: AudioOutput { volume: P.gain(win.volume); muted: win.muted }
        onMediaStatusChanged: {
            if (mediaStatus === MediaPlayer.EndOfMedia) Qt.callLater(win.ended);
            else if (mediaStatus === MediaPlayer.LoadedMedia || mediaStatus === MediaPlayer.BufferedMedia) win.loaded();
        }
        onErrorOccurred: (code, text) => {
            if (code === MediaPlayer.NoError || !win.file) return;
            console.warn("player:", text);
            checker.code = code;
            checker.text = text;
            checker.command = ["test", "-e", win.file];
            checker.rerun();
        }
    }
    IdleInhibitor { window: win; enabled: player.playing && win.video }
    MprisLink {
        id: bus
        wanted: win.file !== ""
        position: () => player.position
        info: ({ playing: player.playing, loaded: win.file !== "" && !win.trouble, stopped: player.playbackState === MediaPlayer.StoppedState, uri: V.uriOf(win.file), title: win.songTitle, artist: win.artist, album: win.album, art: V.uriOf(win.cover), length: win.length, rate: player.playbackRate, volume: win.muted ? 0 : win.volume, loop: win.loop, next: win.hasNext, prev: win.hasPrev, seekable: player.seekable })
        onAsked: m => win.obey(m)
    }

    FileView { id: store; path: Paths.stateDir + "/player.json"; blockAllReads: true; blockWrites: true; atomicWrites: true; printErrors: false }
    Timer { id: keep; interval: 800; onTriggered: win.remember() }
    Timer { interval: 15000; repeat: true; running: player.playing; onTriggered: win.remember() }

    FolderListModel {
        id: folder
        folder: win.file && win.chosen.length === 0 && win.kind ? V.uriOf(V.dirOf(win.file)) : ""
        nameFilters: P.filters(win.kind)
        caseSensitive: false
        showDirs: false
        showHidden: V.nameOf(win.file).startsWith(".")
        onStatusChanged: Qt.callLater(win.lookBeside)
        onCountChanged: Qt.callLater(win.lookBeside)
    }
    function lookBeside(): void {
        if (chosen.length || folder.status !== FolderListModel.Ready) return;
        beside = paths(folder).sort((a, b) => FB._natural(V.nameOf(a), V.nameOf(b)));
    }
    FolderListModel {
        id: subFolder
        folder: win.kind === "video" ? V.uriOf(V.dirOf(win.file)) : ""
        nameFilters: P.subFilters()
        caseSensitive: false
        showDirs: false
        showHidden: true
        onStatusChanged: Qt.callLater(win.findSubs)
        onCountChanged: Qt.callLater(win.findSubs)
    }
    RerunProcess {
        id: subs
        stdout: StdioCollector {
            onStreamFinished: {
                if (!win.subPath || subs.again) return;
                win.cues = P.parseSubs(text, P.subsKind(win.subPath));
                if (win.cues.length === 0) win.say(I18n.tr("Không đọc được tệp phụ đề"));
            }
        }
    }
    RerunProcess { id: art; stdout: StdioCollector { onStreamFinished: if (!art.again && win.kind !== "video") win.cover = text.trim() } }
    RerunProcess {
        id: checker
        property int code: 0
        property string text: ""
        onExited: r => {
            if (again) return;
            const p = P.problem(code, r === 0);
            win.trouble = p === "missing" ? I18n.tr("Không tìm thấy tệp") : p === "unreadable" ? I18n.tr("Tệp hỏng hoặc định dạng không được hỗ trợ") : text;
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
        property string next: ""
        stderr: StdioCollector { id: trashErr }
        onExited: code => {
            if (code !== 0) { win.say(I18n.tr("Không bỏ được vào thùng rác") + ": " + trashErr.text.trim().split("\n").pop()); return; }
            win.chosen = win.chosen.filter(p => p !== target);
            win.say(I18n.tr("Đã bỏ vào thùng rác"));
            if (win.file !== target) return;
            if (next) { win.show(next); return; }
            player.stop();
            player.source = "";
            win.file = "";
            win.beside = [];
        }
    }
    Process {
        id: raiser
        command: Proc.run(["niri", "msg", "--json", "windows"])
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const w = JSON.parse(text).find(x => x.pid === Quickshell.processId);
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
            win.chosen = win.chosen.concat(win.chosen.length ? [path] : [win.file, path]);
            return "ok";
        }
        function run(line: string): string { const m = P.busCommand(line); if (!m) return "no"; win.obey(m); return "ok"; }
        function state(): string {
            return JSON.stringify({ file: win.file, index: win.index, count: win.list.length, playing: player.playing, position: player.position, length: win.length, rate: player.playbackRate, volume: win.volume, muted: win.muted, loop: win.loop, video: win.video, audio: [player.activeAudioTrack, player.audioTracks.length], embedded: [player.activeSubtitleTrack, player.subtitleTracks.length], subs: win.subPath, cues: win.cues.length, line: line.text, cover: win.cover, title: win.songTitle, artist: win.artist, trouble: win.trouble, note: win.note });
        }
    }
    Timer { id: noteTimer; interval: 2200; onTriggered: win.note = "" }

    Item {
        id: keys
        anchors.fill: parent
        focus: true
        Keys.onPressed: e => {
            const ctrl = e.modifiers & Qt.ControlModifier, shift = e.modifiers & Qt.ShiftModifier, k = e.key;
            if (k === Qt.Key_Escape) { if (win.menuOn || win.pickerOn) { win.menuOn = false; win.pickerOn = false; } else if (win.fullscreen) win.fullscreen = false; else win.leave(); }
            else if (k === Qt.Key_Q || (ctrl && k === Qt.Key_W)) win.leave();
            else if (ctrl && k === Qt.Key_O) win.choose();
            else if (k === Qt.Key_Space || k === Qt.Key_K) win.toggle();
            else if (k === Qt.Key_Left || k === Qt.Key_Right) win.seek(player.position + (k === Qt.Key_Left ? -1 : 1) * (ctrl ? 60000 : shift ? 1000 : 5000));
            else if (k === Qt.Key_Up || k === Qt.Key_Down) win.setVolume(win.volume + (k === Qt.Key_Up ? 0.05 : -0.05));
            else if (k === Qt.Key_M) win.setMuted(!win.muted);
            else if (k === Qt.Key_F || k === Qt.Key_F11) win.fullscreen = !win.fullscreen;
            else if (k === Qt.Key_N || k === Qt.Key_PageDown) win.go(1);
            else if (k === Qt.Key_P || k === Qt.Key_PageUp) win.go(-1);
            else if (k === Qt.Key_Home) win.seek(0);
            else if (k >= Qt.Key_0 && k <= Qt.Key_9 && !ctrl) win.seek(player.duration * (k - Qt.Key_0) / 10);
            else if (k === Qt.Key_BracketLeft || k === Qt.Key_BracketRight) win.setRate(P.speedStep(player.playbackRate, k === Qt.Key_BracketRight ? 1 : -1));
            else if (k === Qt.Key_Backspace) win.setRate(1);
            else if (k === Qt.Key_S) win.cycleSubs();
            else if (k === Qt.Key_A) win.cycleAudio();
            else if (k === Qt.Key_Z) win.delaySubs(shift ? 0 : -100);
            else if (k === Qt.Key_X) win.delaySubs(100);
            else if (k === Qt.Key_L) win.queueOn = !win.queueOn;
            else if (k === Qt.Key_R) win.setLoop(P.nextLoop(win.loop));
            else if (k === Qt.Key_T) { win.pickerOn = false; win.menuOn = !win.menuOn; }
            else if (k === Qt.Key_O && shift) win.openWith();
            else if (k === Qt.Key_O) Quickshell.execDetached(Opener.dirArgv(V.dirOf(win.file)));
            else if (k === Qt.Key_Delete) win.trash();
            else return;
            win.wake();
            e.accepted = true;
        }

        VideoOutput { id: output; anchors.fill: parent }
        MouseArea {
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: bar.opacity === 0 ? Qt.BlankCursor : Qt.ArrowCursor
            onPositionChanged: win.wake()
            onClicked: { win.wake(); if (win.menuOn || win.pickerOn) { win.menuOn = false; win.pickerOn = false; } else if (win.video) single.restart(); }
            onDoubleClicked: { single.stop(); if (win.video) win.fullscreen = !win.fullscreen; }
            onWheel: w => win.setVolume(win.volume + (w.angleDelta.y > 0 ? 0.05 : -0.05))
            Timer { id: single; interval: Qt.styleHints.mouseDoubleClickInterval; onTriggered: win.toggle() }
        }
        DropArea {
            anchors.fill: parent
            onDropped: d => { const p = P.dropped(d.urls); if (p.length) { win.openAll(p); d.accept(Qt.CopyAction); } }
        }

        Column {
            anchors.centerIn: parent
            visible: win.file === ""
            spacing: Theme.spacing.large
            MaterialIcon { anchors.horizontalCenter: parent.horizontalCenter; icon: "play_circle"; font.pixelSize: 72; color: Theme.colors.m3outline }
            Chip { anchors.horizontalCenter: parent.horizontalCenter; icon: "folder_open"; text: I18n.tr("Chọn video hoặc nhạc"); onClicked: win.choose() }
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
            visible: win.file !== "" && !win.video && win.trouble === "" && win.placed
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

        Text {
            id: line
            visible: text !== ""
            text: win.cues.length ? P.cueAt(win.cues, player.position, win.subDelay) : ""
            textFormat: Text.StyledText
            anchors { left: parent.left; right: parent.right; bottom: parent.bottom; leftMargin: parent.width * 0.06; rightMargin: parent.width * 0.06; bottomMargin: bar.opacity > 0 ? bar.height + Theme.spacing.large * 2 : parent.height * 0.05 }
            horizontalAlignment: Text.AlignHCenter
            wrapMode: Text.Wrap
            color: "white"
            style: Text.Outline
            styleColor: "black"
            font { family: Theme.fontFamily; pixelSize: Math.max(16, Math.round(parent.height * 0.045)); weight: Font.DemiBold }
        }

        QueuePanel {
            visible: win.queueOn && win.list.length > 0
            anchors { right: parent.right; top: parent.top; bottom: bar.top; margins: Theme.spacing.large }
            width: Math.min(320, parent.width * 0.5)
            files: win.list
            current: win.index
            onPicked: i => win.show(win.list[i])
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
                const a = V.launchArgv(id, win.file);
                if (a) { player.pause(); Quickshell.execDetached(a); }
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

        Timer { id: idle; interval: 2500; running: true }
        StyledRect {
            id: bar
            visible: win.file !== "" && opacity > 0
            opacity: !win.video || !player.playing || idle.running || win.menuOn || win.pickerOn || win.queueOn || barHover.hovered || times.dragging ? 1 : 0
            Behavior on opacity { Anim { kind: "effects" } }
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
                SeekRow { id: times; Layout.fillWidth: true; position: player.position; length: win.length; seekable: player.seekable; onSought: ms => win.seek(ms) }
                RowLayout {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    IconButton { icon: win.muted || win.volume === 0 ? "volume_off" : win.volume < 0.5 ? "volume_down" : "volume_up"; tooltip: I18n.tr("Tắt tiếng"); onClicked: win.setMuted(!win.muted) }
                    StyledSlider {
                        visible: rows.width >= 480
                        Layout.preferredWidth: 96
                        focusPolicy: Qt.NoFocus
                        value: win.muted ? 0 : win.volume
                        onMoved: { win.volume = value; win.muted = false; keep.restart(); }
                    }
                    Item { Layout.fillWidth: true }
                    IconButton { icon: "skip_previous"; tooltip: I18n.tr("Bài trước"); disabled: !win.hasPrev; onClicked: win.go(-1) }
                    IconButton { icon: player.playing ? "pause" : "play_arrow"; type: "tonal"; iconSize: 28; tooltip: player.playing ? I18n.tr("Tạm dừng") : I18n.tr("Phát"); onClicked: win.toggle() }
                    IconButton { icon: "skip_next"; tooltip: I18n.tr("Bài sau"); disabled: !win.hasNext; onClicked: win.go(1) }
                    Item { Layout.fillWidth: true }
                    IconButton { icon: win.loop === "one" ? "repeat_one" : "repeat"; toggled: win.loop !== "none"; tooltip: win.loopName(win.loop); onClicked: win.setLoop(P.nextLoop(win.loop)) }
                    IconButton { icon: "tune"; toggled: win.menuOn; tooltip: I18n.tr("Tiếng, phụ đề, tốc độ"); onClicked: { win.pickerOn = false; win.menuOn = !win.menuOn; } }
                    IconButton { icon: "queue_music"; toggled: win.queueOn; tooltip: I18n.tr("Danh sách phát"); onClicked: win.queueOn = !win.queueOn }
                    IconButton { visible: rows.width >= 420; icon: "open_in_new"; toggled: win.pickerOn; tooltip: I18n.tr("Mở bằng ứng dụng khác"); onClicked: win.openWith() }
                    IconButton { icon: win.fullscreen ? "fullscreen_exit" : "fullscreen"; tooltip: I18n.tr("Toàn màn hình"); onClicked: win.fullscreen = !win.fullscreen }
                }
            }
        }
    }
}
