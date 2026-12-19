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

// Clipboard history via cliphist. Watchers store new text/images while the shell runs. The list is
// read when the launcher opens (and on each copy while its clipboard view shows); image previews
// are decoded only for that view, once each, and decoded files cliphist no longer has are removed.
// A password manager's copy (marked sensitive by wl-paste) is never stored; pinned texts (5.57) are
// kept by the shell in ~/.local/state/hoangducdt/clip-pins.json (0600) — lib/clipboard.js.
Singleton {
    id: root

    property bool available: false
    // 6.4 private mode: while paused nothing new is stored (the watchers are stopped)
    readonly property bool paused: Config.get("clipboard.paused", false)
    // 6.133.2: with the history encrypted, only once it is loaded (services/ClipCrypt.qml)
    readonly property bool recording: C.recording(available, paused) && ClipCrypt.ready
    function setPaused(on: bool): void { Config.set("clipboard.paused", on); }

    // 6.26: while an excluded app (password managers by default) has the focus, a flag file tells the
    // store watchers to skip (lib/clipboard.js watchCmd / excluded)
    readonly property string skipFile: Paths.runtimeDir + "/" + Paths.appName + "-clip-skip"
    readonly property bool skipping: C.excluded(Niri.focusedWindow?.app_id ?? "", Config.get("clipboard.excludeApps", C.DEFAULT_EXCLUDE), G.matchApp)
    property int skipApplied: -1      // the flag state last written (-1: not yet; the start clears a stale one)
    onSkippingChanged: applySkip()
    Component.onCompleted: applySkip()
    function applySkip(): void {
        if (skipProc.running) return;   // (onExited applies the latest)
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
    property var entries: [] // { line, id, preview, isImage }
    property bool viewing: false        // the launcher's clipboard view is open (Launcher binds it)
    property var decoded: ({})          // ids whose preview file was made this session
    property var pins: []               // [{ text, at }] newest first (lib/clipboard.js)
    readonly property string pinsFile: Paths.stateDir + "/clip-pins.json"

    // 6.97: editors for an image entry (launcher row buttons, Ctrl+E): those installed (lib/clipimg.js)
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
    // a one-time code / secret (5.77): marked sensitive (wl-clipboard 2.3+), so this history skips it;
    // an older wl-copy without --sensitive still copies it, then takes it out of the history (lib/clipboard.js)
    function copySecret(text: string): void {
        Quickshell.execDetached(C.copySecretCmd(text));
    }
    // pin a history entry (text only): cliphist gives the whole text back, then it is kept here
    function pin(entry: var): void {
        if (!entry || entry.isImage || pinDecoder.running) return;
        pinDecoder.line = entry.line;
        pinDecoder.running = true;
    }
    function unpin(text: string): void { savePins(C.removePin(pins, text)); }
    function savePins(list: var): void {
        pins = list;
        pinWriter.pending = C.serializePins(list);
        if (pinWriter.running) pinWriter.again = true;
        else pinWriter.running = true;
    }

    // 6.123.1: an edited text entry is stored as the newest, then the old one deleted (lib/clipboard.js);
    // an edited pin keeps its place
    function saveEdit(entry: var, text: string): void {
        if (!entry || entry.isImage || !C.editable(text) || editSaver.running) return;
        saveTags(Tg.move(tags, Tg.key(entry.preview), Tg.keyOfText(text)));   // (6.123.2: its tags go along)
        editSaver.command = C.editSaveCmd(entry.line, text);
        editSaver.running = true;
    }
    function savePinEdit(oldText: string, text: string): void {
        if (!C.editable(text)) return;
        savePins(C.replacePin(pins, oldText, text));
        saveTags(Tg.move(tags, Tg.keyOfText(oldText), Tg.keyOfText(text)));
    }
    // 6.123.2: tags of an entry / a pin, by a hash of cliphist's preview of the text (lib/cliptags.js)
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
        onExited: root.refresh()
    }

    function refresh(): void {
        if (available) lister.running = true;
    }
    function copy(entry: var): void {
        Quickshell.execDetached(["sh", "-c", 'printf "%s" "$1" | cliphist decode | wl-copy', "sh", entry.line]);
    }
    // 6.76: its content is kept aside first (state dir, 0600) so Undo can store it again (as the newest)
    function remove(entry: var): void {
        const kept = Paths.stateDir + "/undo/clip-" + Date.now();
        Quickshell.execDetached(["sh", "-c", 'umask 077; mkdir -p -- "${2%/*}" && printf "%s" "$1" | cliphist decode > "$2"; printf "%s" "$1" | cliphist delete', "sh", entry.line, kept]);
        entries = entries.filter(e => e.id !== entry.id);
        Undo.push(I18n.tr("Đã xoá mục clipboard"), () => {
            Quickshell.execDetached(["sh", "-c", '[ -s "$1" ] && cliphist store < "$1"; rm -f -- "$1"', "sh", kept]);
            Qt.callLater(root.refresh);
        });
    }
    function wipe(): void {
        // (6.76: with the copies kept for undo)
        Quickshell.execDetached(["sh", "-c", 'cliphist wipe; rm -rf "$1"; rm -f -- "$2"/clip-*', "sh", Paths.cacheDir + "/clip", Paths.stateDir + "/undo"]);
        entries = [];
        saveTags(Tg.clean(tags, pins.map(p => Tg.keyOfText(p.text))));   // (6.123.2: the pins' stay)
    }
    // 6.40 (lib/cliptidy.js): wiped once per login (clipboard.clearOnStart) and/or every N hours
    // (clipboard.clearEveryHours, the last time in clearedFile); export / import of the text entries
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
    // (exit code and output can arrive in either order: the notice waits for both)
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

    // Decoded image file for previews (generated on demand).
    function imageFile(entry: var): string {
        return Paths.cacheDir + "/clip/" + entry.id + ".img";
    }
    function ensureImage(entry: var): void {
        // Decode to a temp file then rename, so previews never see a half-written image.
        Quickshell.execDetached(["sh", "-c", 'mkdir -p "$(dirname "$2")"; test -s "$2" || { printf "%s" "$1" | cliphist decode > "$2.tmp.$$" && mv -f "$2.tmp.$$" "$2"; rm -f "$2.tmp.$$"; }', "sh", entry.line, imageFile(entry)]);
    }

    // 5.96.1: installed from the launcher's row (Software.installPackages): looked for again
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

    // 6.40: once per login (the flag in the runtime dir survives a shell reload, not a log out) — 6.133.2:
    // after the encrypted history is loaded (else the load would bring the wiped history back)
    readonly property bool canClearStart: available && clearOnStart && ClipCrypt.ready
    property bool clearStartDone: false
    onCanClearStartChanged: if (canClearStart && !clearStartDone) {
        clearStartDone = true;
        starter.command = T.startArgv(Paths.runtimeDir + "/" + Paths.appName + "-clip-started", Paths.cacheDir + "/clip");
        starter.running = true;
    }

    // the watchers are started again when one dies (compositor reset, wl-clipboard updated, OOM):
    // else the history stopped silently until the next start (audit 3 R1#11)
    // (from 3 s, doubling up to a minute: a wl-paste that dies at once doesn't respawn every 3 s for ever)
    property var watchState: ({ fails: 0, since: 0 })
    function watchDied(): void {
        if (!recording) return;   // stopped on purpose (paused, 6.4): not a death to back off from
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
    // 6.88: how many entries cliphist keeps (0 = its own 750); the clipboard given back when the app
    // that copied closes (lib/clipboard.js keepCmd — never a secret or an excluded app's copy)
    readonly property int maxItems: C.maxItems(Config.get("clipboard.maxItems", 0))
    readonly property bool keepOnClose: Config.get("clipboard.keepOnClose", false) === true
    // 6.88: deleting an entry / wiping the history in the launcher asks for a second key
    readonly property bool confirmDelete: Config.get("clipboard.confirmDelete", false) === true
    // (a new limit: the store watchers start again with it — watchDied relaunches them)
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

    // Refresh the list shortly after every clipboard change (after cliphist stored it) — only while
    // the list is open (a wl-paste watching for nobody, all the time: audit 4 R5#P3)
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
                // previews only for the clipboard view, each image once (not from UI bindings)
                if (root.viewing) {
                    const d = Object.assign({}, root.decoded);
                    for (const e of root.entries.filter(e => e.isImage && !d[e.id]).slice(0, 50)) { root.ensureImage(e); d[e.id] = true; }
                    root.decoded = d;
                }
                // tags of entries no longer in the history nor pinned (not on an empty / failed list)
                // (the whole list: only the first 200 are shown)
                if (root.tagsLoaded && all.length > 0 && Object.keys(root.tags).length > 0)
                    root.saveTags(Tg.clean(root.tags, all.map(l => Tg.key(l.slice(l.indexOf("\t") + 1))).concat(root.pins.map(p => Tg.keyOfText(p.text)))));
                // decoded files of entries cliphist has dropped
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
    // written with umask 077 through a temp file (lib/proc.js atomicWriteArgv); a save asked while
    // one runs is written right after it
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
