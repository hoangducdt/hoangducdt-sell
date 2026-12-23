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
import "../lib/cliptags.js" as Tg

Singleton {
    id: root

    property bool available: false
    readonly property bool paused: Config.get("clipboard.paused", false)
    readonly property bool recording: C.recording(available, paused) && ClipCrypt.ready
    function setPaused(on: bool): void { Config.set("clipboard.paused", on); }

    readonly property string skipFile: Paths.runtimeDir + "/" + Paths.appName + "-clip-skip"
    readonly property bool skipping: C.excluded(Niri.focusedWindow?.app_id ?? "", Config.get("clipboard.excludeApps", C.DEFAULT_EXCLUDE), G.matchApp)
    property int skipApplied: -1
    onSkippingChanged: applySkip()
    Component.onCompleted: applySkip()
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
    property var pins: []
    readonly property string pinsFile: Paths.stateDir + "/clip-pins.json"

    property var imageTools: []
    function openImage(entry: var, tool: string): void {
        if (!entry?.isImage) return;
        const a = CI.openArgv(tool, imageFile(entry), CI.fileName(Paths.runtimeDir, Paths.appName, entry));
        if (a.length) Quickshell.execDetached(a);
    }
    Process {
        running: true
        command: Proc.haveArgv(CI.NAMES)
        stdout: StdioCollector { onStreamFinished: root.imageTools = CI.tools(Proc.present(text)) }
    }
    function copyText(text: string): void { Quickshell.execDetached(C.copyTextCmd(text)); }
    function copySecret(text: string): void {
        Quickshell.execDetached(C.copySecretCmd(text));
    }
    function pin(entry: var): void {
        if (!entry || entry.isImage || pinDecoder.running) return;
        pinDecoder.line = C.idOnly(entry.line);
        pinDecoder.running = true;
    }
    function unpin(text: string): void { savePins(C.removePin(pins, text)); }
    function savePins(list: var): void {
        pins = list;
        pinWriter.pending = C.serializePins(list);
        if (pinWriter.running) pinWriter.again = true;
        else pinWriter.running = true;
    }

    function saveEdit(entry: var, text: string): void {
        if (!entry || entry.isImage || !C.editable(text) || editSaver.running) return;
        saveTags(Tg.move(tags, Tg.key(entry.preview), Tg.keyOfText(text)));
        const job = C.editSaveCmd(entry.line, text);
        editSaver.command = job.command;
        editSaver.environment = job.environment;
        editSaver.running = true;
    }
    function savePinEdit(oldText: string, text: string): void {
        if (!C.editable(text)) return;
        savePins(C.replacePin(pins, oldText, text));
        saveTags(Tg.move(tags, Tg.keyOfText(oldText), Tg.keyOfText(text)));
    }
    property var tags: ({})
    property bool tagsLoaded: false
    readonly property string tagsFile: Paths.stateDir + "/clip-tags.json"
    function entryTags(entry: var): var { return tags[Tg.key(entry.preview)] ?? []; }
    function pinTags(text: string): var { return tags[Tg.keyOfText(text)] ?? []; }
    function setEntryTags(entry: var, list: var): void { saveTags(Tg.set(tags, Tg.key(entry.preview), list)); }
    function setPinTags(text: string, list: var): void { saveTags(Tg.set(tags, Tg.keyOfText(text), list)); }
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
        onExited: { if (root.cleaning.length) Qt.callLater(root.cleanNext); else ClipCrypt.save(); }
    }

    function refresh(): void {
        if (available) lister.running = true;
    }
    function copy(entry: var): void {
        Quickshell.execDetached(["sh", "-c", 'printf "%s" "$1" | cliphist decode | wl-copy', "sh", C.idOnly(entry.line)]);
    }
    function remove(entry: var): void {
        const kept = Paths.stateDir + "/undo/clip-" + Date.now();
        clean(["sh", "-c", 'umask 077; mkdir -p -- "${2%/*}" && printf "%s" "$1" | cliphist decode > "$2"; printf "%s" "$1" | cliphist delete', "sh", C.idOnly(entry.line), kept]);
        entries = entries.filter(e => e.id !== entry.id);
        Undo.push(I18n.tr("Đã xoá mục clipboard"), () => {
            Quickshell.execDetached(["sh", "-c", '[ -s "$1" ] && cliphist store < "$1"; rm -f -- "$1"', "sh", kept]);
            Qt.callLater(root.refresh);
        });
    }
    function wipe(): void {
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
        porter.command = T.exportArgv(folder + "/" + T.exportName(new Date()));
        porter.running = true;
    }
    function importFrom(file: string): void {
        if (porter.running || !file) return;
        porter.importing = true;
        porter.command = T.importArgv(file);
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
        property int code: -1
        property string out: ""
        property int parts: 0
        onRunningChanged: if (running) { code = -1; out = ""; parts = 0; }
        stdout: StdioCollector { onStreamFinished: { porter.out = text; porter.finish(); } }
        onExited: c => { porter.code = c; porter.finish(); }
        function finish(): void {
            if (++parts < 2) return;
            const n = Number(out.trim()) || 0;
            Quickshell.execDetached(Proc.notifyArgv(
                code !== 0 ? (importing ? I18n.tr("Không nhập được lịch sử clipboard") : I18n.tr("Không xuất được lịch sử clipboard"))
                           : importing ? I18n.tr("Đã nhập %1 mục clipboard").arg(n) : I18n.tr("Đã xuất %1 mục clipboard").arg(n),
                code === 3 ? I18n.tr("Tệp không phải bản xuất lịch sử clipboard của shell.") : "",
                { icon: "edit-paste" }));
            if (importing) root.refresh();
        }
    }

    function imageFile(entry: var): string {
        return Paths.cacheDir + "/clip/" + entry.id + ".img";
    }
    function ensureImage(entry: var): void {
        Quickshell.execDetached(["sh", "-c", 'mkdir -p "$(dirname "$2")"; test -s "$2" || { printf "%s" "$1" | cliphist decode > "$2.tmp.$$" && mv -f "$2.tmp.$$" "$2"; rm -f "$2.tmp.$$"; }', "sh", C.idOnly(entry.line), imageFile(entry)]);
    }

    Connections { target: Software; function onPackagesInstalled(names: var): void { if (names.indexOf("cliphist") >= 0) probe.running = true; } }
    Process {
        id: probe
        running: true
        command: Proc.haveArgv(["cliphist", "wl-paste"])
        stdout: StdioCollector {
            onStreamFinished: {
                const h = Proc.present(text);
                root.available = !!h["cliphist"] && !!h["wl-paste"];
            }
        }
    }

    readonly property bool canClearStart: available && clearOnStart && ClipCrypt.ready
    property bool clearStartDone: false
    onCanClearStartChanged: if (canClearStart && !clearStartDone) {
        clearStartDone = true;
        starter.command = T.startArgv(Paths.runtimeDir + "/" + Paths.appName + "-clip-started", Paths.cacheDir + "/clip");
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
        command: Proc.guarded(C.watchCmd("text", root.skipFile, root.maxItems))
        onStarted: root.watchState = { fails: root.watchState.fails, since: Date.now() }
        onExited: root.watchDied()
    }
    Process {
        id: imageWatch
        running: root.recording
        command: Proc.guarded(C.watchCmd("image", root.skipFile, root.maxItems))
        onStarted: root.watchState = { fails: root.watchState.fails, since: Date.now() }
        onExited: root.watchDied()
    }
    readonly property int maxItems: C.maxItems(Config.get("clipboard.maxItems", 0))
    readonly property bool keepOnClose: Config.get("clipboard.keepOnClose", false) === true
    readonly property bool confirmDelete: Config.get("clipboard.confirmDelete", false) === true
    onMaxItemsChanged: { for (const p of [textWatch, imageWatch]) if (p.running) p.signal(15); }
    Process {
        id: keepWatch
        running: root.recording && root.keepOnClose
        command: Proc.guarded(C.keepCmd(Paths.runtimeDir + "/" + Paths.appName + "-clip-kept", root.skipFile))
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

    Process {
        id: lister

        command: Proc.run(["cliphist", "list"])
        stdout: StdioCollector {
            onStreamFinished: {
                const all = text.split("\n").filter(l => l.includes("\t"));
                root.entries = all.slice(0, 200).map(l => {
                    const tab = l.indexOf("\t");
                    const preview = l.slice(tab + 1);
                    return { line: l, id: l.slice(0, tab), preview, isImage: /^\[\[ binary data .* (png|jpe?g|webp|gif|bmp)/i.test(preview) };
                });
                if (root.viewing) {
                    const d = Object.assign({}, root.decoded);
                    for (const e of root.entries.filter(e => e.isImage && !d[e.id]).slice(0, 50)) { root.ensureImage(e); d[e.id] = true; }
                    root.decoded = d;
                }
                if (root.tagsLoaded && all.length > 0 && Object.keys(root.tags).length > 0)
                    root.saveTags(Tg.clean(root.tags, all.map(l => Tg.key(l.slice(l.indexOf("\t") + 1))).concat(root.pins.map(p => Tg.keyOfText(p.text)))));
                pruner.keep = root.entries.filter(e => e.isImage).map(e => e.id + ".img").join("\n") + "\n";
                pruner.running = true;
            }
        }
    }
    FileView {
        path: root.pinsFile
        printErrors: false
        onLoaded: root.pins = C.parsePins(text())
    }
    Process {
        id: pinDecoder
        property string line: ""
        command: ["sh", "-c", 'printf "%s" "$1" | cliphist decode', "sh", line]
        stdout: StdioCollector {
            onStreamFinished: root.savePins(C.addPin(root.pins, text, Date.now()))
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
        command: ["sh", "-c", 'cd "$1" 2>/dev/null || exit 0; k=$(cat); for f in *.img; do [ -e "$f" ] || continue; printf "%s\n" "$k" | grep -qxF -- "$f" || rm -f -- "$f"; done', "sh", Paths.cacheDir + "/clip"]
        stdinEnabled: true
        onStarted: { write(keep); stdinEnabled = false; }
        onExited: stdinEnabled = true
    }
}
