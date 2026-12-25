pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.config
import "../lib/docker.js" as D
import "../lib/launcher.js" as L
import "../lib/maintenance.js" as Mt
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property var data: D.parse("")
    property var store: D.parseStore("")
    property var stats: ({})
    readonly property bool installed: data.state === "ok" || data.state === "noaccess"
    readonly property var ids: data.containers.map(c => c.id)
    readonly property var byId: { const o = {}; for (const c of data.containers) o[c.id] = c; return o; }
    readonly property int unusedImages: store.images.filter(i => i.dangling).length
    property int users: 0
    property string busy: ""
    property string error: ""
    property string openId: ""
    property string logsOf: ""
    readonly property ListModel logModel: ListModel {}
    readonly property var _raw: []
    property bool volumesShown: false
    onVolumesShownChanged: if (volumesShown) storeReader.rerun()
    property string layersOf: ""
    property var layers: []
    property string pulling: ""
    property var pull: ({ layers: {}, done: 0, total: 0 })

    function acquire(): void { users++; refresh(); storeReader.rerun(); }
    function release(): void { users = Math.max(0, users - 1); if (users === 0) hideLogs(); }
    function refresh(): void { reader.rerun(); }
    function imageUsed(image: var): bool { return data.containers.some(c => c.imageId === image.id || c.image === image.ref); }

    function act(action: string, id: string): void { _run(id, D.actionArgv(action, id)); }
    function setRestart(id: string, policy: string): void { _run(id, D.restartArgv(id, policy)); }
    function setMem(id: string, bytes: real): void { _run(id, D.memArgv(id, bytes, data.mem)); }
    function setCpus(id: string, cpus: real): void { _run(id, D.cpuArgv(id, cpus, data.cpus)); }
    function removeImage(ref: string): void { _run(ref, D.imageRmArgv(ref)); }
    function removeVolume(name: string): void { _run(name, D.volumeRmArgv(name)); }
    function removeNetwork(id: string): void { _run(id, D.networkRmArgv(id)); }
    function prune(what: string): void { _run("prune", D.pruneArgv(what)); }
    function _run(key: string, argv: var): void {
        if (!argv || actor.running) return;
        busy = key; error = "";
        actor.command = Proc.run(argv); actor.running = true;
    }
    function openShell(id: string): void {
        const a = D.shellArgv(id);
        if (a) Quickshell.execDetached(Mt.inTerminal(Config.terminal(), I18n.tr("Xong — Enter để đóng cửa sổ này."), a, L.terminalArgv));
    }
    function pullImage(ref: string): bool {
        const r = D.cleanRef(ref);
        if (!r) { error = I18n.tr("Tên image không hợp lệ: %1").arg(ref); return false; }
        if (puller.running) return false;
        error = ""; pulling = r; pull = { layers: {}, done: 0, total: 0 };
        puller.command = Proc.run(D.pullArgv(r)); puller.running = true;
        return true;
    }
    function cancelPull(): void { if (puller.running) puller.running = false; }
    function showLogs(id: string): void {
        const a = D.logsArgv(id, 200);
        if (!a) return;
        logger.running = false;
        logsOf = id; logModel.clear(); _raw.length = 0;
        logger.command = Proc.guarded(a); logger.running = true;
    }
    function hideLogs(): void { logger.running = false; logsOf = ""; logModel.clear(); _raw.length = 0; }
    function _logTick(): void {
        if (!_raw.length) return;
        const add = D.logBatch([], _raw.splice(0)), over = logModel.count + add.length - D.LOG_KEEP;
        if (over > 0) logModel.remove(0, Math.min(over, logModel.count));
        logModel.append(add.map(l => ({ line: l })));
    }
    function showLayers(id: string): void {
        const a = D.layersArgv(id);
        if (!a) return;
        layersOf = id; layers = [];
        layerReader.running = false;
        layerReader.command = Proc.run(a); layerReader.running = true;
    }
    function hideLayers(): void { layersOf = ""; layers = []; }

    Component.onCompleted: refresh()
    Timer { interval: root.data.state === "noaccess" ? 15000 : 5000; repeat: true; running: root.users > 0; onTriggered: { root.refresh(); root._readStats(); } }
    Timer { interval: 60000; repeat: true; running: root.users > 0; onTriggered: storeReader.rerun() }
    Timer { interval: 200; repeat: true; running: root.logsOf !== ""; onTriggered: root._logTick() }
    function _readStats(): void {
        if (data.containers.some(c => c.state === "running")) { if (!statsReader.running) statsReader.running = true; }
        else stats = {};
    }

    RerunProcess {
        id: reader
        command: Proc.run(D.readArgv())
        stdout: StdioCollector {
            onStreamFinished: {
                const first = !Object.keys(root.stats).length;
                root.data = D.parse(text);
                if (first && root.users > 0) root._readStats();
            }
        }
    }
    RerunProcess {
        id: storeReader
        command: Proc.run(D.storeArgv(root.volumesShown))
        stdout: StdioCollector { onStreamFinished: root.store = D.parseStore(text, root.store) }
    }
    RerunProcess {
        id: statsReader
        command: Proc.run(D.statsArgv())
        stdout: StdioCollector { onStreamFinished: root.stats = D.parseStats(text) }
    }
    Process {
        id: actor
        stderr: StdioCollector { id: actErr }
        onExited: code => {
            root.error = code === 0 ? "" : D.errorText(actErr.text) || I18n.tr("Lỗi %1").arg(code);
            root.busy = "";
            root.refresh(); storeReader.rerun();
            if (root.logsOf && !logger.running) root.showLogs(root.logsOf);
        }
    }
    Process {
        id: puller
        stdout: SplitParser { onRead: line => root.pull = D.pullStep(root.pull, line) }
        stderr: StdioCollector { id: pullErr }
        onExited: (code, status) => {
            if (code !== 0 && status === 0) root.error = D.errorText(pullErr.text) || I18n.tr("Lỗi %1").arg(code);
            root.pulling = "";
            storeReader.rerun();
        }
    }
    Process {
        id: logger
        stdout: SplitParser { onRead: line => { root._raw.push(line); if (root._raw.length > 4 * D.LOG_KEEP) root._raw.splice(0, 3 * D.LOG_KEEP); } }
    }
    Process {
        id: layerReader
        stdout: StdioCollector { onStreamFinished: root.layers = D.parseLayers(text) }
    }
}
