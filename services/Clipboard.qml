pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/proc.js" as Proc
import "../lib/clipboard.js" as C
import "../lib/gamemode.js" as G
import "../lib/cliptidy.js" as T
import "../lib/clipimg.js" as CI
import "../lib/clipstore.js" as CS
import "../lib/cliptags.js" as Tg

Singleton {
    id: root

    property var tools: ({})
    readonly property bool sell: ClipCrypt.sell
    readonly property string bin: ClipCrypt.bin
    readonly property bool available: !!tools["wl-paste"] && (sell || !!tools["cliphist"])
    property int damaged: 0
    Connections {
        target: ClipCrypt
        function onReadyChanged(): void {
            if (ClipCrypt.ready && root.viewing) root.refresh();
            else if (!ClipCrypt.ready) { root.entries = []; root.storePins = []; }
        }
    }
    onSellChanged: { entries = []; decoded = ({}); damaged = 0; if (viewing) refresh(); }
    readonly property bool paused: Config.get("clipboard.paused", false)
    readonly property bool recording: C.recording(available, paused) && ClipCrypt.ready && storeDecided
    readonly property bool storeDecided: CS.storeDecided({ loaded: Config.loadedOk && !Config.parseError, set: Config.isSet("clipboard.sellStore"), built: ClipCrypt.built, encrypt: ClipCrypt.on, looked: oldLooked, auto: autoStore })
    function setPaused(on: bool): void { Config.set("clipboard.paused", on); }

    readonly property string skipFile: Paths.runtimeDir + "/" + Paths.appName + "-clip-skip"
    readonly property bool skipping: C.excluded(Niri.focusedWindow?.app_id ?? "", Config.get("clipboard.excludeApps", C.DEFAULT_EXCLUDE), G.matchApp)
    property int skipApplied: -1
    onSkippingChanged: applySkip()
    Component.onCompleted: { applySkip(); lookOld(); }
    function applySkip(): void {
        if (skipProc.running) return;
        const want = skipping ? 1 : 0;
        if (want === skipApplied) return;
        skipProc.want = want;
        skipProc.running = true;
    }
    Process {
        id: skipProc
        property int want: 0
        command: ["sh", "-c", 'if [ "$1" = 1 ]; then : > "$2"; else rm -f -- "$2"; fi', "sh", String(want), root.skipFile]
        onExited: { root.skipApplied = skipProc.want; root.applySkip(); }
    }
    property var entries: []
    property bool viewing: false
    property var decoded: ({})
    property var pinList: []
    property var storePins: []
    readonly property var pins: sell ? storePins : pinList
    readonly property string pinsFile: Paths.stateDir + "/clip-pins.json"

    property var imageHave: ({})
    readonly property var imageTools: CI.tools(imageHave, Config.get("screenshot.editor", "builtin"))
    function openImage(entry: var, tool: string): void {
        if (!entry?.isImage) return;
        const to = CI.fileName(Paths.runtimeDir, Paths.appName, entry), t = CI.openArgv(tool, imageFile(entry), to);
        const a = sell ? CS.openCmd(bin, entry.id, to, CI.toolArgv(tool, to)) : t;
        if (!a.length) return;
        if (tool !== "annotate") { Quickshell.execDetached(a); return; }
        if (imgWriter.running) return;
        imgWriter.target = to;
        imgWriter.command = a;
        imgWriter.running = true;
    }
    Process {
        id: imgWriter
        property string target: ""
        onExited: code => { if (code === 0 && imgWriter.target) Screenshot.annotate(imgWriter.target); }
    }
    Process {
        running: true
        command: Proc.haveArgv(CI.NAMES)
        stdout: StdioCollector { onStreamFinished: root.imageHave = Proc.present(text) }
    }
    function copyText(text: string): void { Quickshell.execDetached(C.copyTextCmd(text)); }
    function copySecret(text: string): void {
        if (sell) Quickshell.execDetached(CS.copySecretCmd(bin, text));
        else Quickshell.execDetached(C.copySecretCmd(text));
    }
    function pin(entry: var): void {
        if (!entry || entry.isImage) return;
        if (sell) { clean([bin, "pin", entry.id]); return; }
        if (pinDecoder.running) return;
        pinDecoder.line = C.idOnly(entry.line);
        pinDecoder.running = true;
    }
    function pinOf(p: var): var { return p && p.id ? storePins.find(x => x.id === p.id) ?? null : null; }
    function copyPin(p: var): void {
        if (sell && p.id) Quickshell.execDetached(CS.copyCmd(bin, p.id));
        else copyText(p.text);
    }
    function unpin(p: var): void { if (sell) { const s = pinOf(p); if (s) clean([bin, "unpin", s.id]); } else if (p) savePins(C.removePin(pins, p.text)); }
    function savePins(list: var): void {
        pinList = list;
        pinWriter.pending = C.serializePins(list);
        if (pinWriter.running) pinWriter.again = true;
        else pinWriter.running = true;
    }

    function saveEdit(entry: var, text: string): void {
        if (!entry || entry.isImage || !C.editable(text) || editSaver.running) return;
        if (!sell) saveTags(Tg.move(tags, Tg.key(entry.preview), Tg.keyOfText(text)));
        const job = sell ? CS.replaceCmd(bin, entry.id, text) : C.editSaveCmd(entry.line, text);
        editSaver.command = job.command;
        editSaver.environment = job.environment;
        editSaver.running = true;
    }
    function savePinEdit(p: var, text: string): void {
        if (!p || !C.editable(text)) return;
        if (sell) { const s = pinOf(p); if (s) saveEdit(s, text); return; }
        savePins(C.replacePin(pins, p.text, text));
        saveTags(Tg.move(tags, Tg.keyOfText(p.text), Tg.keyOfText(text)));
    }
    property var tags: ({})
    property bool tagsLoaded: false
    readonly property string tagsFile: Paths.stateDir + "/clip-tags.json"
    function entryTags(entry: var): var { return sell ? entry.tags ?? [] : tags[Tg.key(entry.preview)] ?? []; }
    function pinTags(p: var): var { return !p ? [] : sell ? pinOf(p)?.tags ?? [] : tags[Tg.keyOfText(p.text)] ?? []; }
    function setEntryTags(entry: var, list: var): void { if (sell) clean([bin, "tag", entry.id].concat(list)); else saveTags(Tg.set(tags, Tg.key(entry.preview), list)); }
    function setPinTags(p: var, list: var): void { if (!p) return; if (sell) { const s = pinOf(p); if (s) setEntryTags(s, list); } else saveTags(Tg.set(tags, Tg.keyOfText(p.text), list)); }
    function saveTags(map: var): void {
        if (JSON.stringify(map) === JSON.stringify(tags)) return;
        tags = map;
        tagWriter.pending = Tg.serialize(map);
        if (tagWriter.running) tagWriter.again = true;
        else tagWriter.running = true;
    }
    FileView {
        path: root.tagsFile
        printErrors: false
        onLoaded: { root.tags = Tg.parse(text()); root.tagsLoaded = true; }
        onLoadFailed: root.tagsLoaded = true
    }
    Process {
        id: tagWriter
        property string pending: ""
        property bool again: false
        command: Proc.atomicWriteArgv(root.tagsFile)
        stdinEnabled: true
        onStarted: { write(pending); stdinEnabled = false; }
        onExited: { stdinEnabled = true; if (again) { again = false; running = true; } }
    }
    Process {
        id: editSaver
        command: ["sh", "-c", "true"]
        onExited: { ClipCrypt.save(); root.refresh(); }
    }
    property var cleaning: []
    function clean(argv: var): void {
        cleaning = cleaning.concat([argv]);
        cleanNext();
    }
    function cleanNext(): void {
        if (cleaner.running || !cleaning.length) return;
        cleaner.command = Proc.run(cleaning[0]);
        cleaning = cleaning.slice(1);
        cleaner.running = true;
    }
    Process {
        id: cleaner
        onExited: { if (root.cleaning.length) Qt.callLater(root.cleanNext); else { ClipCrypt.save(); if (root.sell) root.refresh(); } }
    }

    function refresh(): void {
        if (!available || !ClipCrypt.ready) return;
        const a = Proc.ask(lister.running, lister.again);
        lister.again = a.again;
        if (a.start) lister.running = true;
    }
    function readCmd(entry: var, max: int): var {
        return sell ? CS.readCmd(bin, entry.id, max) : ["sh", "-c", 'printf "%s" "$1" | cliphist decode | head -c "$2"', "sh", C.idOnly(entry.line), String(max)];
    }
    function copy(entry: var): void {
        if (sell) { Quickshell.execDetached(CS.copyCmd(bin, entry.id)); return; }
        Quickshell.execDetached(["sh", "-c", 'printf "%s" "$1" | cliphist decode | wl-copy', "sh", C.idOnly(entry.line)]);
    }
    function remove(entry: var): void {
        if (sell) {
            clean([bin, "delete", entry.id]);
            entries = entries.filter(e => e.id !== entry.id);
            Undo.push(I18n.tr("Đã xoá mục clipboard"), () => root.clean([root.bin, "undelete", entry.id]));
            return;
        }
        const kept = Paths.stateDir + "/undo/clip-" + Date.now();
        clean(["sh", "-c", 'umask 077; mkdir -p -- "${2%/*}" && printf "%s" "$1" | cliphist decode > "$2"; printf "%s" "$1" | cliphist delete', "sh", C.idOnly(entry.line), kept]);
        entries = entries.filter(e => e.id !== entry.id);
        Undo.push(I18n.tr("Đã xoá mục clipboard"), () => {
            Quickshell.execDetached(["sh", "-c", '[ -s "$1" ] && cliphist store < "$1"; rm -f -- "$1"', "sh", kept]);
            Qt.callLater(root.refresh);
        });
    }
    function wipe(): void {
        if (sell) {
            clean(CS.wipeCmd(bin, [ClipCrypt.pictures]));
            entries = [];
            decoded = ({});
            return;
        }
        clean(["sh", "-c", 'cliphist wipe; rm -rf "$1"; rm -f -- "$2"/clip-*', "sh", Paths.cacheDir + "/clip", Paths.stateDir + "/undo"]);
        entries = [];
        saveTags(Tg.clean(tags, pins.map(p => Tg.keyOfText(p.text))));
    }
    readonly property bool clearOnStart: Config.get("clipboard.clearOnStart", false) === true
    readonly property int clearEveryHours: T.hours(Config.get("clipboard.clearEveryHours", 0))
    readonly property string clearedFile: Paths.stateDir + "/clip-cleared"
    property real lastCleared: 0
    function tidy(): void {
        if (!available) return;
        const d = T.due(lastCleared, Date.now(), clearEveryHours);
        if (d === "wipe") wipe();
        if (d) {
            lastCleared = Date.now();
            Quickshell.execDetached(["sh", "-c", 'mkdir -p "$(dirname "$1")" && printf "%s" "$2" > "$1"', "sh", clearedFile, String(lastCleared)]);
        }
    }
    function exportTo(folder: string): void {
        if (porter.running || !folder) return;
        porter.importing = false;
        porter.store = sell;
        const to = folder + "/" + T.exportName(new Date());
        porter.command = sell ? Proc.run([bin, "export", to]) : T.exportArgv(to);
        porter.running = true;
    }
    function importFrom(file: string): void {
        if (porter.running || !file) return;
        porter.importing = true;
        porter.store = sell;
        porter.command = sell ? Proc.run([bin, "import", file]) : T.importArgv(file);
        porter.running = true;
    }
    FileView {
        path: root.clearedFile
        printErrors: false
        onLoaded: root.lastCleared = Number(text().trim()) || 0
    }
    Timer {
        running: root.available && root.clearEveryHours > 0
        interval: 600000
        repeat: true
        triggeredOnStart: true
        onTriggered: root.tidy()
    }
    Process {
        id: starter
        onExited: root.refresh()
    }
    Process {
        id: porter
        property bool importing: false
        property bool store: false
        property int code: -1
        property string out: ""
        property int parts: 0
        onRunningChanged: if (running) { code = -1; out = ""; parts = 0; }
        stdout: StdioCollector { onStreamFinished: { porter.out = text; porter.finish(); } }
        onExited: c => { porter.code = c; porter.finish(); }
        function finish(): void {
            if (++parts < 2) return;
            const n = store ? CS.count(out) : Number(out.trim()) || 0;
            Quickshell.execDetached(Proc.notifyArgv(
                code !== 0 ? (importing ? I18n.tr("Không nhập được lịch sử clipboard") : I18n.tr("Không xuất được lịch sử clipboard"))
                           : importing ? I18n.tr("Đã nhập %1 mục clipboard").arg(n) : I18n.tr("Đã xuất %1 mục clipboard").arg(n),
                code === 3 ? I18n.tr("Tệp không phải bản xuất lịch sử clipboard của shell.") : "",
                { icon: "edit-paste" }));
            if (importing) root.refresh();
        }
    }

    function imageFile(entry: var): string {
        return ClipCrypt.pictures + "/" + (sell ? "s" : "") + entry.id + ".img";
    }
    function ensureImage(entry: var): void {
        if (sell) { Quickshell.execDetached(CS.thumbCmd(bin, entry.id, imageFile(entry))); return; }
        Quickshell.execDetached(["sh", "-c", 'mkdir -p "$(dirname "$2")"; test -s "$2" || { printf "%s" "$1" | cliphist decode > "$2.tmp.$$" && mv -f "$2.tmp.$$" "$2"; rm -f "$2.tmp.$$"; }', "sh", C.idOnly(entry.line), imageFile(entry)]);
    }

    property bool offAfterInstall: false
    Connections {
        target: Software
        function onPackagesInstalled(names: var): void { if (names.indexOf("cliphist") >= 0) probe.running = true; }
        function onJobChanged(): void { if (Software.job && !Software.job.running && (Software.job.packages ?? []).indexOf("cliphist") >= 0 && Software.job.code !== 0) root.offAfterInstall = false; }
    }
    Process {
        id: probe
        running: true
        command: Proc.haveArgv(["cliphist", "wl-paste"])
        stdout: StdioCollector {
            onStreamFinished: {
                root.tools = Proc.present(text);
                if (root.offAfterInstall && CS.offPlan(root.tools) === "off") { root.offAfterInstall = false; Config.set("clipboard.sellStore", false); }
            }
        }
    }

    readonly property bool canClearStart: available && clearOnStart && ClipCrypt.ready
    property bool clearStartDone: false
    onCanClearStartChanged: if (canClearStart && !clearStartDone) {
        clearStartDone = true;
        const flag = Paths.runtimeDir + "/" + Paths.appName + "-clip-started";
        starter.command = sell ? CS.startCmd(bin, flag, [ClipCrypt.pictures]) : T.startArgv(flag, Paths.cacheDir + "/clip");
        starter.running = true;
    }

    property var watchState: ({ fails: 0, since: 0 })
    function watchDied(): void {
        if (!recording) return;
        const r = Proc.restartPlan(watchState, Date.now(), { base: 3000, cap: 60000 });
        watchState = { fails: r.fails, since: watchState.since };
        relaunch.interval = r.delay;
        relaunch.restart();
    }
    Process {
        id: textWatch
        running: root.recording
        command: Proc.guarded(root.sell ? CS.watchCmd(root.bin, "text", root.skipFile, root.maxItems) : C.watchCmd("text", root.skipFile, root.maxItems))
        onStarted: root.watchState = { fails: root.watchState.fails, since: Date.now() }
        onExited: root.watchDied()
    }
    Process {
        id: imageWatch
        running: root.recording
        command: Proc.guarded(root.sell ? CS.watchCmd(root.bin, "image", root.skipFile, root.maxItems) : C.watchCmd("image", root.skipFile, root.maxItems))
        onStarted: root.watchState = { fails: root.watchState.fails, since: Date.now() }
        onExited: root.watchDied()
    }
    readonly property int maxItems: C.maxItems(Config.get("clipboard.maxItems", 0))
    readonly property string keptFile: Paths.runtimeDir + "/" + Paths.appName + "-clip-kept"
    readonly property bool keepOnClose: Config.get("clipboard.keepOnClose", false) === true
    readonly property bool confirmDelete: Config.get("clipboard.confirmDelete", false) === true
    onMaxItemsChanged: { for (const p of [textWatch, imageWatch]) if (p.running) p.signal(15); }
    Process {
        id: keepWatch
        running: root.recording && root.keepOnClose
        command: Proc.guarded(root.sell ? CS.keepCmd(root.bin, root.keptFile, root.skipFile) : C.keepCmd(root.keptFile, root.skipFile))
        onStarted: root.watchState = { fails: root.watchState.fails, since: Date.now() }
        onExited: if (root.keepOnClose) root.watchDied()
    }
    Timer {
        id: relaunch
        interval: 3000
        onTriggered: if (root.recording) for (const p of [textWatch, imageWatch].concat(root.keepOnClose ? [keepWatch] : [])) if (!p.running) p.running = true
    }

    Process {
        id: changeWatch
        running: root.available && root.viewing
        command: Proc.guarded(["wl-paste", "--watch", "echo"])
        stdout: SplitParser {
            onRead: if (root.viewing) refreshLater.restart()
        }
    }
    Timer {
        id: refreshLater
        interval: 400
        onTriggered: root.refresh()
    }

    function showPictures(): void {
        if (viewing) {
            const d = Object.assign({}, decoded);
            for (const e of entries.filter(e => e.isImage && !d[e.id]).slice(0, 50)) { ensureImage(e); d[e.id] = true; }
            decoded = d;
        }
        pruner.keep = entries.filter(e => e.isImage).map(e => imageFile(e).split("/").pop()).join("\n") + "\n";
        pruner.running = true;
    }
    function showStore(l: var): void {
        entries = l.entries.slice(0, 200);
        storePins = l.pins;
        damaged = l.damaged;
        showPictures();
    }

    property string switchError: ""
    property bool needGo: false
    readonly property bool switching: switcher.running
    readonly property var oldPlaces: ({ cacheDir: ClipCrypt.cacheDir, runDir: ClipCrypt.runDir, file: ClipCrypt.file, pins: pinsFile, tags: tagsFile, undo: Paths.stateDir + "/undo", left: leftFile })
    readonly property string leftFile: Paths.stateDir + "/clip-left.json"
    property bool oldHistory: false
    property bool oldLooked: false
    readonly property bool autoStore: CS.autoStore({ loaded: Config.loadedOk && !Config.parseError, set: Config.isSet("clipboard.sellStore"), built: ClipCrypt.built, looked: oldLooked, old: oldHistory, encrypt: ClipCrypt.on })
    onAutoStoreChanged: if (autoStore) Qt.callLater(() => { if (autoStore) Config.set("clipboard.sellStore", true); })
    property int switchLeft: 0
    function useStore(on: bool): void {
        switchError = "";
        switchLeft = 0;
        needGo = false;
        if (!on) {
            if (CS.offPlan(tools) === "off") { Config.set("clipboard.sellStore", false); return; }
            offAfterInstall = Software.installPackages(["cliphist"]);
            if (!offAfterInstall) switchError = I18n.tr("Chưa cài %1").arg("cliphist");
            return;
        }
        if (switcher.running || !ClipCrypt.ready) return;
        switcher.command = CS.switchCmd(bin, Quickshell.shellDir + "/scripts/clip-build.sh", ClipCrypt.on, pinsFile, tagsFile, leftFile);
        switcher.running = true;
    }
    function dropOld(): void {
        if (!sell || oldProc.running) return;
        oldProc.command = CS.oldCmd(true, oldPlaces);
        oldProc.dropping = true;
        oldProc.running = true;
    }
    function lookOld(): void {
        if (oldProc.running) return;
        oldProc.command = CS.oldCmd(false, oldPlaces);
        oldProc.dropping = false;
        oldProc.running = true;
    }
    Process {
        id: switcher
        stdout: StdioCollector { id: switchOut }
        onExited: code => {
            root.switchError = CS.errorOf(code);
            root.switchLeft = code === 0 ? CS.switchLeft(switchOut.text) : 0;
            root.needGo = code === CS.NEED_GO;
            ClipCrypt.look();
            if (code !== 0) return;
            Config.set("clipboard.sellStore", true);
            root.lookOld();
        }
    }
    Process {
        id: oldProc
        property bool dropping: false
        stdout: StdioCollector { id: oldOut }
        onExited: code => {
            root.oldHistory = !dropping && code === 0;
            if (!dropping) root.oldLooked = true;
            root.switchLeft = dropping || code !== 0 ? 0 : CS.switchLeft(oldOut.text, root.switchLeft);
            if (dropping) { root.pinList = []; root.tags = ({}); }
        }
    }
    Process {
        id: lister
        property bool again: false
        property bool store: false
        command: Proc.run(root.sell ? CS.listCmd(root.bin) : ["cliphist", "list"])
        onStarted: store = root.sell
        onExited: code => {
            if (store && root.sell && (code === 2 || code === 4)) ClipCrypt.failed(code);
            if (again) Qt.callLater(root.refresh);
        }
        stdout: StdioCollector {
            onStreamFinished: {
                if (lister.store !== root.sell) { lister.again = true; return; }
                if (lister.store) { root.showStore(CS.parseList(text)); return; }
                const all = text.split("\n").filter(l => l.includes("\t"));
                root.entries = all.slice(0, 200).map(l => {
                    const tab = l.indexOf("\t");
                    const preview = l.slice(tab + 1);
                    return { line: l, id: l.slice(0, tab), preview, isImage: /^\[\[ binary data .* (png|jpe?g|webp|gif|bmp)/i.test(preview) };
                });
                root.showPictures();
                if (root.tagsLoaded && all.length > 0 && Object.keys(root.tags).length > 0)
                    root.saveTags(Tg.clean(root.tags, all.map(l => Tg.key(l.slice(l.indexOf("\t") + 1))).concat(root.pins.map(p => Tg.keyOfText(p.text)))));
            }
        }
    }
    FileView {
        path: root.pinsFile
        printErrors: false
        onLoaded: root.pinList = C.parsePins(text())
    }
    Process {
        id: pinDecoder
        property string line: ""
        command: ["sh", "-c", 'printf "%s" "$1" | cliphist decode', "sh", line]
        stdout: StdioCollector {
            onStreamFinished: root.savePins(C.addPin(root.pinList, text, Date.now()))
        }
    }
    Process {
        id: pinWriter
        property string pending: ""
        property bool again: false
        command: Proc.atomicWriteArgv(root.pinsFile)
        stdinEnabled: true
        onStarted: { write(pending); stdinEnabled = false; }
        onExited: { stdinEnabled = true; if (again) { again = false; running = true; } }
    }
    Process {
        id: pruner
        property string keep: ""
        command: ["sh", "-c", 'cd "$1" 2>/dev/null || exit 0; k=$(cat); for f in *.img; do [ -e "$f" ] || continue; printf "%s\n" "$k" | grep -qxF -- "$f" || rm -f -- "$f"; done', "sh", ClipCrypt.pictures]
        stdinEnabled: true
        onStarted: { write(keep); stdinEnabled = false; }
        onExited: stdinEnabled = true
    }
}
