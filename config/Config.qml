pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.services
import "../lib/merge.js" as Merge
import "../lib/defaults.js" as Defaults
import "../lib/screencfg.js" as SC
import "../lib/launcher.js" as L
import "../lib/proc.js" as Proc

// Config = defaults (lib/defaults.js) deep-merged with ~/.config/hoangducdt/config.json.
// Hot reloads on file change. A corrupt file keeps the last good data and is never overwritten; the
// user is told (a notification, a red strip in Settings) and can open it or start over (the broken
// file is kept beside it). An empty file once loaded (another program rewriting it in place) keeps
// memory and holds writes until it has content again (lib/merge.js readText; dev/config-truncate.sh).
// Writes are gathered (300 ms): a dragged slider writes once, not per step.
Singleton {
    id: root

    property var user: ({})
    readonly property var data: Merge.deepMerge(Defaults.DEFAULTS, user)
    property bool loadedOk: false
    property bool parseError: false   // also set on read errors: writes are refused
    property bool midWrite: false     // read the file empty (another program rewriting it): keep memory, hold writes
    property bool heldWrite: false    // a write asked for meanwhile: done once the file has content again
    property string errorText: ""     // what is wrong with the file (Settings shows it)
    property string notifiedFor: ""   // the broken content already notified (not again per reload)
    property var pendingSets: []      // set() calls made before the first load

    function get(path: string, fallback: var): var {
        return Merge.getPath(data, path, fallback);
    }

    function set(path: string, value: var): void {
        user = Merge.setPath(user, path, value);
        if (!loadedOk) {
            pendingSets = pendingSets.concat([[path, value]]);
            return;
        }
        if (parseError) {
            console.warn("[sell] config.json đang lỗi cú pháp — không ghi đè, thay đổi chỉ áp dụng tạm thời:", path);
            return;
        }
        writeTimer.restart();
    }
    // Bar / dock per screen (lib/screencfg.js): the screen's own value, else the common one.
    // screen "" = the common value.
    function forScreen(section: string, screen: string, key: string, fallback: var): var {
        return SC.get(data, section, screen, key, fallback, screenIds);
    }
    // port → "make model serial" of the connected monitors: a screen's own bar/dock settings are
    // kept under its monitor, so they follow it to another port (lib/screencfg.js screenKey)
    property var screenIds: ({})
    property bool screenIdsReady: false   // first answer in (until then saved keys can't be matched)
    // an answer asked after the last screen change is in (a monitor just plugged in has its id): the
    // ids of before the plug made a known monitor on a new port look new (audit 6 R3#L3)
    property int screensGen: 0
    property int askedGen: 0
    property int idsGen: 0
    readonly property bool screenIdsFresh: screenIdsReady && idsGen === screensGen
    function screenKey(port: string): string { return SC.screenKey(screenIds, port); }
    // bar.screens / dock.screens as the ports those monitors are on now (saved as monitor keys)
    function screensOf(section: string): var { return SC.toPorts(get(section + ".screens", []), screenIds); }
    function setScreens(section: string, ports: var): void { set(section + ".screens", SC.toKeys(ports, screenIds)); }
    function portsOf(list: var): var { return SC.toPorts(list, screenIds); }
    function keysOf(ports: var): var { return SC.toKeys(ports, screenIds); }
    function portOf(entry: string): string { return SC.toPorts([entry], screenIds)[0]; }
    // a { screen → value } map saved by monitor key, read by port
    function byPort(map: var): var { return SC.mapToPorts(map, screenIds); }
    function screenKeys(ports: var): var { const o = {}; for (const p of ports) o[p] = screenKey(p); return o; }
    RerunProcess {
        id: outputsProc
        running: true
        command: Proc.run(["niri", "msg", "--json", "outputs"])
        onStarted: root.askedGen = root.screensGen
        stdout: StdioCollector {
            onStreamFinished: {
                try { root.screenIds = SC.idsFromOutputs(JSON.parse(text)); } catch (e) { /* niri not running: ports, as before */ }
                root.idsGen = root.askedGen;
                root.screenIdsReady = true;
            }
        }
    }
    Connections {
        target: Quickshell
        function onScreensChanged() { root.screensGen++; outputsProc.rerun(); }
    }
    // the terminal the shell opens (general.terminal; the old launcher.terminal still read)
    function terminal(): string {
        return L.terminalOf(user);
    }
    // bar clock date style on a screen, judged from the user config only (lib/screencfg.js)
    function clockDateStyle(screen: string): string {
        return SC.dateStyle(user, screen, screenIds);
    }
    function screenHas(section: string, screen: string, key: string): bool {
        return SC.has(data, section, screen, key, screenIds);
    }
    function screenOverrides(section: string, screen: string): var {
        return SC.overrides(data, section, screen, screenIds);
    }
    // value undefined = the screen goes back to the common value for that key
    function setForScreen(section: string, screen: string, key: string, value: var): void {
        // before the first load: queued like set() (under the key known now)
        if (!loadedOk && value !== undefined) set(screen && SC.perScreen(section, key) ? section + ".perScreen." + SC.screenKey(screenIds, screen) + "." + key : section + "." + key, value);
        else replaceUser(SC.set(user, section, screen, key, value, screenIds));
    }
    function clearScreen(section: string, screen: string): void {
        replaceUser(SC.clear(user, section, screen, screenIds));
    }

    function flush(): void {
        if (!loadedOk || parseError) return;
        if (midWrite) { heldWrite = true; return; }
        writeTimer.stop();
        file.setText(JSON.stringify(user, null, 2) + "\n");
    }
    Timer { id: writeTimer; interval: 300; onTriggered: root.flush() }
    Component.onDestruction: if (writeTimer.running) flush()

    // Settings → "start over": the broken file is kept as config.json.broken-<time>, defaults written
    function resetBroken(): void {
        backupBroken.command = ["sh", "-c", 'cp -- "$1" "$1.broken-$(date +%Y%m%d-%H%M%S)" && printf "{}\\n" > "$1"', "sh", Paths.configFile];
        backupBroken.running = true;
    }
    Process { id: backupBroken; onExited: file.reload() }
    // the "config.json is broken" notification (critical: never times out) — its id, to replace it on a
    // new error and close it once the file reads again (it would stay up, saying a fixed file is broken)
    property int errorNotifId: 0
    Process {
        id: notifier
        stdout: StdioCollector { onStreamFinished: { const n = parseInt(text); if (n > 0) root.errorNotifId = n; } }
    }
    Process { id: notifCloser }
    function closeErrorNotif(): void {
        notifiedFor = "";                          // broken again later, even the same way: told again
        if (!errorNotifId) return;
        notifCloser.command = ["gdbus", "call", "--session", "--dest", "org.freedesktop.Notifications", "--object-path", "/org/freedesktop/Notifications",
            "--method", "org.freedesktop.Notifications.CloseNotification", String(errorNotifId)];
        notifCloser.running = true;
        errorNotifId = 0;
    }

    // Replace the whole user config (presets). Same guards as set().
    function replaceUser(next: var): void {
        if (!Merge.isPlainObject(next)) return;
        user = next;
        if (!loadedOk || parseError) return;
        writeTimer.restart();
    }

    function finishLoad(): void {
        const wasLoaded = loadedOk;
        loadedOk = true;
        if (!wasLoaded && pendingSets.length > 0) {
            const queued = pendingSets;
            pendingSets = [];
            for (const [p, v] of queued)
                set(p, v);
        }
    }

    FileView {
        id: file

        path: Paths.configFile
        watchChanges: true
        printErrors: false
        atomicWrites: true

        onFileChanged: reload()
        onLoaded: {
            try {
                // empty once loaded: being rewritten (or emptied) — memory stays, writes wait for the
                // next read with content (the watcher sees the writer finish)
                const parsed = Merge.readText(text(), root.loadedOk);
                if (parsed === null) {
                    root.midWrite = true;
                    return;
                }
                root.midWrite = false;
                const held = root.heldWrite;
                root.heldWrite = false;
                // a newer change of ours waits to be written: it wins; same content: no churn
                const next = Merge.readBack(parsed, root.user, writeTimer.running || held);
                if (held) writeTimer.restart();
                if (next !== null)
                    root.user = next;
                root.parseError = false;
                root.errorText = "";
                root.closeErrorNotif();
                root.finishLoad();
            } catch (e) {
                root.parseError = true;
                root.errorText = String(e.message ?? e);
                console.warn("[sell] config.json lỗi, giữ cấu hình trước đó:", e);
                // once per broken content: the shell keeps running on the last good settings, and
                // nothing changed in Settings is saved until the file is fixed
                const sig = String(text().length) + ":" + root.errorText;
                if (sig !== root.notifiedFor) {
                    root.notifiedFor = sig;
                    notifier.command = Proc.run(["notify-send", "-p", "-r", String(root.errorNotifId), "-u", "critical", "-a", "sell", I18n.tr("config.json bị lỗi cú pháp"),
                        I18n.tr("Thay đổi trong Cài đặt sẽ không được lưu cho tới khi sửa file (%1). Mở Cài đặt để xem.").arg(Proc.escBody(root.errorText))]);
                    notifier.running = true;
                }
            }
        }
        onLoadFailed: err => {
            if (err === FileViewError.FileNotFound) {
                root.finishLoad();
            } else {
                root.parseError = true;
                root.errorText = err === FileViewError.PermissionDenied ? I18n.tr("Không có quyền đọc config.json")
                    : err === FileViewError.NotAFile ? I18n.tr("config.json không phải là tệp") : I18n.tr("Không đọc được tệp");
                console.warn("[sell] không đọc được config.json, tạm không ghi:", err);
            }
        }
    }
}
