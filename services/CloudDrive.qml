import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/onedrivesell.js" as S
import "../lib/proc.js" as Proc

// 6.159.8.1 / 6.160.5: one cloud drive of Sell's own daemon (docs/6.159-onedrive-daemon.md,
// lib/onedrivesell.js ACCOUNTS) — OneDriveSell and GoogleDriveSell are the two, each its own process, folder
// and settings. One connection to its control socket (protocol: docs/6.159.7-onedrive-ipc.md) — subscribed to its events, the status
// asked again on each sync / send and every 15 s, connected again when the daemon restarts. Only when the
// `sell-onedrive` binary is installed.
Singleton {
    id: root

    required property string account                       // "onedrive" / "gdrive"
    readonly property var spec: S.ACCOUNTS[account]
    readonly property string name: spec.name
    // the texts are OneDrive's; for the other drive its names are put in (lib/i18n.js finds the translation)
    function tr(text: string): string { return I18n.tr(S.brand(text, account)); }

    property bool installed: false
    readonly property bool running: sock.connected
    property var model: S.fromStatus({})
    readonly property var info: S.stateInfo(running ? model.state : "")
    readonly property var transfers: S.transferList(model)
    readonly property bool attention: running && S.attention(model)
    property string message: ""          // the answer to the last command (gone after S.MESSAGE_MS — UX-11)
    property string messageAt: "top"     // where Settings shows it: next to what was pressed (S.messagePlace)
    onMessageChanged: if (message !== "") messageClear.restart()
    Timer { id: messageClear; interval: S.MESSAGE_MS; onTriggered: root.message = "" }
    property bool messageOk: true
    readonly property string socketPath: Paths.runtimeDir + spec.socket

    property int _id: 0
    property var _pending: ({})          // id → command

    // (optional ones untyped: a string parameter turned a missing one into "undefined" — UX-16)
    // Settings' activity list shows all ("Show all"): asked for all at once, then each round (P5-6)
    property bool activityAll: false
    onActivityAllChanged: if (running) send("activity", "", 0, "", "", 0, 0, S.watchMax("activity", activityAll))
    function send(cmd: string, path: var, seconds: var, item: var, by: var, kbps: var, value: var, max: var): void {
        if (!sock.connected) return;
        const id = ++_id;
        _pending[id] = cmd;
        sock.write(S.request(cmd, path, id, seconds, item, by, kbps, value, max));
        sock.flush();
    }
    // at most one status a second: the first at once, what came meanwhile once at the end (pinning a big
    // folder sends two events a file, each asking for one — audit 6.159.10 P5-3)
    function refresh(): void {
        if (refreshGap.running) { refreshGap.again = true; return; }
        send("status", "");
        refreshGap.restart();
    }
    Timer {
        id: refreshGap
        property bool again: false
        interval: 1000
        onTriggered: if (again) { again = false; root.refresh(); }
    }
    // the whole activity list (waiting, finished lately): asked every 2 s while Settings shows it
    property var activity: S.fromActivity(null)
    property bool watchActivity: false
    // recently deleted (here or elsewhere), to bring back from OneDrive's recycle bin — asked with it
    property var deleted: []
    Timer {
        interval: 2000; repeat: true; triggeredOnStart: true
        running: root.watchActivity && root.running
        onTriggered: S.WATCH.forEach(c => root.send(c, "", 0, "", "", 0, 0, S.watchMax(c, root.activityAll)))
    }
    // folder backup (6.159.11.8), as OneDrive's own: Desktop / Documents / Pictures moved into OneDrive
    property var backup: []
    function backupSet(key: string, on: bool): void { send(on ? "backupStart" : "backupStop", "", 0, key); }
    function undelete(item: string): void { send("undelete", "", 0, item); }

    // Auto-pause (6.159.11.9), as OneDrive's own: on a metered network / in battery saver, taken up again
    // when that ends; a pause of the user's own is left alone, and "Resume" means sync anyway
    readonly property bool pauseMetered: Config.get(spec.cfg + ".pauseMetered", true)
    readonly property bool pauseSaver: Config.get(spec.cfg + ".pauseSaver", true)
    readonly property string autoReason: S.autoReason({ metered: Network.metered, saver: PowerProfile.current === "power-saver", onBattery: Battery.onBattery },
                                                      { metered: pauseMetered, saver: pauseSaver })
    property var _autoSt: S.AUTO_START
    property string autoPaused: ""       // why it is paused by this ("metered" / "saver"), "" otherwise
    function _autoPause(): void {
        if (!running || model.state === "need-login" || model.state === "") return;
        const r = S.autoStep(_autoSt, autoReason, !!model.paused, model.pausedBy);
        _autoSt = r.st;
        autoPaused = r.st.auto ? autoReason : "";
        if (r.act === "pause") send("pause", "", 0, "", "auto");
        else if (r.act === "resume") send("resume", "");
    }
    onAutoReasonChanged: _autoPause()
    onRunningChanged: _autoSt = S.autoOnConnect()
    function pause(): void { send("pause", ""); }
    // for a while (2 / 8 / 24 hours, as OneDrive's own): it takes up again by itself
    function pauseFor(hours: int): void { send("pause", "", hours * 3600); }
    // "until 14:30" (today) / "until 14:30 Sat" (later): when a pause for a while ends; "" for none
    function pausedUntilText(): string {
        if (!model.pausedUntil) return "";
        const t = new Date(model.pausedUntil * 1000);
        const sameDay = t.toDateString() === new Date().toDateString();
        return Qt.formatTime(t, "HH:mm") + (sameDay ? "" : " " + Qt.locale({ vi: "vi_VN", en: "en_US", zh: "zh_CN" }[I18n.lang] || "vi_VN").toString(t, "ddd"));
    }
    function resume(): void { send("resume", ""); }
    function retry(): void { send("retry", ""); }
    function syncNow(): void { send("sync", ""); }
    // only the deletions shown (the status's deletesUpTo, or the notice's own) — audit 6.159.10 F-R2-02
    function confirmDeletes(upTo: var): void { send("confirmDeletes", "", 0, String(upTo || model.deletesUpTo)); }
    function keepDeletes(): void { send("keepDeletes", ""); }
    function pin(path: string): void { send("pin", path); }
    function unpin(path: string): void { send("unpin", path); }
    function free(path: string): void { send("free", path); }
    function openMount(): void { if (model.mount) Qt.openUrlExternally("file://" + model.mount); }
    // sign-in inside the daemon: it answers with the page, and for OneDrive a code; the page opens in
    // the browser, the code shows in Settings (and is copied); the end comes as a "login" event
    function login(): void { send("login", ""); }
    function logout(): void { send("logout", ""); }
    function cancelLogin(): void { send("loginCancel", ""); } // (the wait in the browser ended — R4-F6)

    // where the drive shows (<account>.json mountDir; the daemon makes it, ~/OneDrive / ~/GoogleDrive by default)
    property string mountDir: ""
    property string dirProblem: ""       // why the folder just picked can't be used (Vietnamese source)
    readonly property string shownDir: running && model.mount ? model.mount : (mountDir || Paths.home + "/" + spec.dir)
    // a new folder: checked (empty or new), written, the service restarted there; "" or why not
    function setMountDir(dir: string): void {
        const d = String(dir).replace(/^~(?=\/|$)/, Paths.home).replace(/\/+$/, "");
        if (dirCheck.running) { dirCheck.next = d; return; } // (after the one running — F-20)
        dirCheck.dir = d;
        dirCheck.command = S.dirCheckCommand(d);
        dirCheck.running = true;
    }
    function _setMountDir(d: string, entries: int, real: string, inside: string): void {
        const other = account === "onedrive" ? GoogleDriveSell : OneDriveSell;
        // (where the other drive keeps its data, installed or not: its state folder, its store — audit 6.160.8 N1)
        const stores = [Paths.stateDir + "/" + other.account, (other.model.files || {}).dir || ""];
        const why = S.mountDirProblem(d, shownDir, entries, other.installed ? other.shownDir : "", { stores: stores, real: real, inside: inside });
        dirProblem = why;
        if (why) return;
        // (kept as the folder it really is: a link as its name is not mounted over — audit 6.160.8.10 F6)
        const keep = real && real[0] === "/" ? real : d;
        if (keep === shownDir || d === shownDir) return;
        setOption("mountDir", keep);
    }
    // speed limits (KB/s, 0 = none), as OneDrive's own
    property int uploadKBps: 0
    property int downloadKBps: 0
    // one key of onedrive.json written (the others kept), then the service restarted to take it — a speed
    // limit is taken while running instead (a restart dropped the drive, open files failed — UX-6)
    // (merged into the file as it is now — read again first: keys written outside the shell stay; a broken
    // file is left as it is, not overwritten with one key — audit 11 R1#1)
    // (one at a time: the next waits for this one to be written — audit 6.160.8 N4)
    readonly property var _saves: S.saveQueue()
    function setOption(key: string, value: var): void { _saves.submit(() => _setOption(key, value)); }
    function _setOption(key: string, value: var): void {
        cfgFile.reload();
        const merged = S.mergeOption(cfgFile.text(), key, value);
        if (merged === null) {
            messageOk = false; messageAt = "top";
            message = I18n.tr("%1 không phải JSON hợp lệ: sửa tay tệp đó").arg(cfgFile.path);
            _saves.done(false);
            return;
        }
        // taken only once written (a write that failed: nothing restarted on a file not changed — R1-19)
        _afterSave = () => {
            _readCfg(JSON.parse(merged));
            const live = S.liveArgs(key, value);
            if (live) { if (running) send("limit", "", 0, live.item, "", live.kbps, live.value); return; }
            // (on but stopped on a cause a restart does not fix — a folder holding files: started again, R3-2)
            if (enabled) restart();
            else if (running) svc(["systemctl", "--user", "try-restart", spec.unit]);
        };
        // (nothing to write: done now — no save would come to free the queue)
        if (merged === cfgFile.text()) { const f = _afterSave; _afterSave = null; f(); _saves.done(true); return; }
        cfgFile.setText(merged);
    }
    // started again (Retry): the cause fixed — files moved away, fuse3 installed
    function restart(): void {
        svc(["sh", "-c", 'systemctl --user reset-failed "$1" 2>/dev/null; systemctl --user restart "$1"', "sh", spec.unit]);
    }
    // Google Drive: the application's file (Google Cloud Console, "Desktop app") put where the daemon reads
    // it — for this user only; started again with it
    function useClient(file: string): void {
        if (!file || clientCopy.running) return;
        clientCopy.command = ["sh", "-c", S.CLIENT_COPY, "sh", file, Paths.configDir + "/gdrive-client.json"];
        clientCopy.running = true;
    }
    Process {
        id: clientCopy
        onExited: code => {
            if (code === 0) { root.restart(); return; }
            root.messageOk = false; root.messageAt = "top";
            root.message = I18n.tr(S.clientCopyMessage(code));
        }
    }
    // why it does not run (the daemon's start-error.json; removed once it mounts) — audit 6.159.10 UX-3
    property var startError: null
    // (turned on, never started, no cause kept: offered to start — UX-7; not in the tray: the shell starts
    // before the daemon at each login)
    readonly property var notRunning: installed && !running && service !== "disabled"
        ? S.notRunningReason(startError || (enabled ? { reason: "stopped" } : null)) : null
    // the folders of the files watched here made first: a FileView whose folder was not there at the start
    // never saw its file come (audit 6.160.8 R3b-M1) — then each read again
    Process {
        id: watchDirs
        running: true
        command: ["mkdir", "-p", "--", Paths.stateDir + "/" + root.account, Paths.dataHome + "/hoangducdt/onedrive"]
        onExited: { startErrFile.reload(); buildErrFile.reload(); pendingView.reload(); }
    }
    FileView {
        id: startErrFile
        path: Paths.stateDir + "/" + root.account + "/start-error.json"
        watchChanges: true
        printErrors: false
        onLoaded: { let o = null; try { o = JSON.parse(text() || "null"); } catch (e) { o = null; } root.startError = o; }
        onLoadFailed: root.startError = null
        onFileChanged: reload()
    }
    // the daemon older than this shell (a git pull loads the QML at once; the daemon is built by the
    // installer): Settings offers to update it — audit 6.159.10 R3-6
    readonly property string buildScript: Quickshell.shellDir + "/scripts/onedrive-build.sh"
    property string build: ""            // S.buildCheck: ok / stale / missing / "" (not asked)
    readonly property bool updating: updater.running
    property bool updateFailed: false
    function update(): void {
        if (updater.running) return;
        updateFailed = false;
        updater.enableAfter = false;
        updater.running = true;
    }
    // the build failed and nothing is installed (its reason kept by onedrive-build.sh — audit 6.159.10 R3-5):
    // Settings offers to install again, then turns it on (the group was chosen)
    property bool buildFailed: false
    FileView {
        id: buildErrFile
        path: Paths.dataHome + "/hoangducdt/onedrive/build-error"
        watchChanges: true
        printErrors: false
        onLoaded: root.buildFailed = true
        onLoadFailed: root.buildFailed = false
        onFileChanged: reload()
    }
    // the install chose this drive and its build failed: the marker its installer wrote, with the folder
    // picked ("" = the default; null = none) — Reinstall turns on only those (audit 6.160.8 R1-13)
    readonly property string pendingFile: Paths.stateDir + "/" + account + "/install-pending"
    property var pendingInstall: null
    FileView {
        id: pendingView
        path: root.pendingFile
        watchChanges: true
        printErrors: false
        onLoaded: root.pendingInstall = text().replace(/\n+$/, "")
        onLoadFailed: root.pendingInstall = null
        onFileChanged: reload()
    }
    property var _afterReinstall: null
    // built, its folder given, turned on; then(): the next drive's (never two builds at once)
    function reinstall(then: var): void {
        if (updater.running || reinstaller.running) return;
        updateFailed = false;
        _afterReinstall = then || null;
        reinstaller.command = S.reinstallCommand(buildScript, account, spec.unit, pendingFile, pendingInstall || "");
        reinstaller.running = true;
    }
    readonly property bool reinstalling: reinstaller.running
    Process {
        id: reinstaller
        onExited: code => {
            root.updateFailed = code !== 0;
            buildCheckProc.running = true; which.running = true; svcGet.running = true;
            const then = root._afterReinstall;
            root._afterReinstall = null;
            if (then) then();
        }
    }
    Process {
        id: buildCheckProc
        command: ["bash", root.buildScript, "--check"]
        stdout: StdioCollector { onStreamFinished: root.build = S.buildCheck(text) }
    }
    Process {
        id: updater
        property bool enableAfter: false
        command: ["sh", "-c", 'bash "$1" >/dev/null 2>&1 && systemctl --user $2 "$3"', "sh", root.buildScript,
                  enableAfter ? "enable --now" : "try-restart", root.spec.unit]
        onExited: code => { root.updateFailed = code !== 0; buildCheckProc.running = true; which.running = true; }
    }
    // the copy here of a file deleted elsewhere stays this long (Settings says it — F-R2-16)
    property real keepDeletedDays: 7
    property real cacheLimitGB: 20     // files not kept always are freed above this (UX-18)
    function _readCfg(o: var): void {
        keepDeletedDays = S.keepDeletedDays(o);
        cacheLimitGB = S.cacheLimitGB(o);
        mountDir = o.mountDir || "";
        uploadKBps = Number(o.uploadKBps) || 0;
        downloadKBps = Number(o.downloadKBps) || 0;
    }

    // the user service (scripts/onedrive-build.sh writes it): OneDrive on / off for good
    property string service: ""          // enabled / disabled / "" (no service: run by hand)
    property bool loginTold: false       // the first-use sign-in notice given this session (S.notices)
    property int missed: 0               // checks in a row that found no daemon (pollMs backs off)
    onServiceChanged: missed = 0         // (turned on in Settings: looked for at once again)
    readonly property bool enabled: service === "enabled"
    function setEnabled(on: bool): void {
        service = on ? "enabled" : "disabled";
        // turned off: folders backed up into OneDrive point back at their old ones first (else they point
        // into a folder that is no longer the drive — audit 6.159.10 R3-3); the files stay in OneDrive
        svc(on ? ["sh", "-c", 'systemctl --user reset-failed "$1" 2>/dev/null; systemctl --user enable --now "$1"', "sh", spec.unit]
            : S.disableCommand(spec.unit, account));
    }
    function openLoginPage(): void { if (model.login && model.login.url) Qt.openUrlExternally(model.login.url); }
    function copyLoginCode(): void { if (model.login) Clipboard.copyText(model.login.code); }

    // desktop notices, as OneDrive's own (lib/onedrivesell.js notices: each once, when it starts)
    function _notify(before: var, after: var, ev: var): void {
        for (const n of S.notices(before, after, ev, { loginTold: root.loginTold })) {
            if (n.key === "firstLogin") root.loginTold = true;
            const fill = t => t.indexOf("%1") >= 0 ? t.arg(n.arg) : t;
            const argv = Proc.notifyArgv(fill(tr(n.title)), fill(tr(n.body)),
                                         { urgency: n.urgency, icon: n.icon, actions: (n.actions || []).map(a => a.key + "=" + tr(a.label)) });
            if (!n.actions) { Quickshell.execDetached(argv); continue; }
            // (with buttons: notify-send waits and prints the one pressed — answered right there)
            askNotice.running = false;
            askNotice.upTo = after.deletesUpTo;
            askNotice.command = Proc.run(argv);
            askNotice.running = true;
        }
    }

    property var _pend: ({})             // the latest progress per file, not applied yet (R5#1)
    function _flushPend(): void {
        pendFlush.stop();
        const m = S.flushTransfers(model, _pend);
        _pend = {};
        if (m !== model) model = m;
    }
    Timer { id: pendFlush; interval: 1000; onTriggered: root._flushPend() }
    function _line(line: string): void {
        const o = S.parseLine(line);
        if (!o) return;
        if (o.event) {
            // progress inside a transfer: gathered, applied once a second (each event rebuilt the model and
            // every bar's tray chip — audit 11 R5#1); anything else applies what was gathered first
            if (o.event === "transfer" && !S.transferBoundary(model, o)) {
                _pend = S.pendTransfer(_pend, o);
                if (!pendFlush.running) pendFlush.start();
                return;
            }
            _flushPend();
            const before = model;
            model = S.applyEvent(model, o);
            _notify(before, model, o);
            // the queue counts come with status only: ask again when a send / sync ends or a transfer starts / ends
            if (o.event === "sent" || o.event === "synced" || S.transferBoundary(before, o) || S.pauseChanged(before, o)) refresh();
            if (o.event === "backup") send("backup", "");
            return;
        }
        const cmd = _pending[o.id];
        delete _pending[o.id];
        if (cmd === "status") {
            if (o.ok) {
                const before = model;
                const next = S.fromStatus(o.result);
                next.batch = S.batch(before.batch, next.queued);   // (the round's steady bar)
                model = next;
                _notify(before, model, null);
                _autoPause();
            }
            return;
        }
        if (cmd === "activity") {
            if (o.ok) activity = S.fromActivity(o.result);
            return;
        }
        if (cmd === "backup") {
            if (o.ok) backup = S.fromBackup(o.result);
            return;
        }
        if (cmd === "backupStart" || cmd === "backupStop") {
            if (!o.ok) { messageOk = false; messageAt = S.messagePlace(cmd); message = I18n.tr("Chưa làm được, thử lại sau"); }
            send("backup", "");
            return;
        }
        if (cmd === "deleted") {
            if (o.ok) deleted = S.fromDeleted(o.result, model.mount);
            return;
        }
        if (cmd === "undelete") {
            messageOk = !!o.ok;
            messageAt = S.messagePlace(cmd);
            message = o.ok ? I18n.tr("Đã khôi phục %1").arg(S.shownName(String(o.result.restored || "").split("/").pop()))
                           : tr(S.undeleteProblem(o.error));
            send("deleted", "");
            return;
        }
        if (cmd === undefined || cmd === "subscribe") return;
        if (cmd === "login") {
            if (o.ok && o.result && o.result.url) { // (a code: OneDrive only — Google's page needs none)
                model = Object.assign({}, model, { login: { url: o.result.url, code: o.result.code || "" }, loginResult: "" });
                if (o.result.code) Clipboard.copyText(o.result.code);
                Qt.openUrlExternally(o.result.url);
                message = "";
            } else if (!o.ok) {
                model = Object.assign({}, model, { loginResult: "failed" });
            }
            return;
        }
        messageOk = !!o.ok;
        messageAt = S.messagePlace(cmd);
        const said = S.commandMessage(cmd, o.result);
        message = o.ok ? (said.text ? said.args.reduce((t, a) => t.arg(a), I18n.tr(said.text)) : "")
                       : I18n.tr("Chưa làm được, thử lại sau");
        refresh();
    }

    Socket {
        id: sock
        path: root.socketPath
        parser: SplitParser { onRead: line => root._line(line) }
        onConnectionStateChanged: {
            if (connected) {
                root.missed = 0;
                root._pending = {};
                write(S.request("subscribe", "", 0));
                flush();
                root.refresh();
            } else { // (what the daemon said is gone with it: a new one is asked — its start may change the backup)
                root._pend = {};
                root.model = S.fromStatus({});
                root.backup = [];
            }
        }
        // (a socket file left behind: the timer looks again, less often — and connects to it no more, R3b-L2)
        onError: { root.missed++; root._refusedSock = root._sockId; }
    }
    Timer { // connect when the daemon starts; status now and then (events carry the rest)
        interval: S.pollMs(sock.connected, root.service, root.missed)
        repeat: true
        running: root.installed
        triggeredOnStart: true
        onTriggered: sock.connected ? root.refresh() : (sockProbe.running = true)
    }
    // a connect only once the socket file is there: each failed one logged a WARN (audit 11 R1#5)
    property string _sockId: ""      // (the socket file last looked at: inode:mtime)
    property string _refusedSock: "" // (one that refused a connect: its daemon gone, the file left)
    Process {
        id: sockProbe
        command: S.sockProbeCommand(root.socketPath)
        stdout: StdioCollector {
            onStreamFinished: {
                const p = S.sockProbeOf(text, root._refusedSock);
                root._sockId = p.id;
                if (p.connect) sock.connected = true; else root.missed++;
            }
        }
    }
    Process {
        id: svcGet
        command: Proc.run(["systemctl", "--user", "is-enabled", root.spec.unit])
        stdout: StdioCollector { onStreamFinished: { const v = text.trim(); root.service = v === "enabled" || v === "disabled" ? v : ""; } }
    }
    // the service's commands, one at a time: one given while another runs waits for it (a Process already
    // running ignores running = true — audit 6.159.10 F-20); one that fails is said
    property var _svcSt: S.PROC_IDLE
    function svc(cmd: var): void {
        const r = S.procStart(_svcSt, cmd);
        _svcSt = r.st;
        if (r.run) { svcSet.command = r.run; svcSet.running = true; }
    }
    Process {
        id: svcSet
        onExited: code => {
            if (code !== 0) { root.messageOk = false; root.messageAt = "top"; root.message = I18n.tr("Chưa làm được, thử lại sau"); }
            const r = S.procDone(root._svcSt);
            root._svcSt = r.st;
            if (r.run) { svcSet.command = r.run; svcSet.running = true; }
            else svcGet.running = true;
        }
    }
    Process {
        id: askNotice
        property real upTo: 0 // (the deletions this notice told of)
        stdout: StdioCollector { onStreamFinished: { const c = S.noticeAction(text); if (c === "confirmDeletes") root.confirmDeletes(askNotice.upTo); else if (c) root.send(c, ""); } }
    }
    Process {
        id: dirCheck
        property string dir: ""
        property string next: "" // (picked while this one ran)
        stdout: StdioCollector {
            onStreamFinished: {
                // (no answer — the check failed — is not "empty": it was written as if fine — F-20)
                const c = S.dirCheckOf(text);
                if (!c) root.dirProblem = S.DIR_UNCHECKED;
                else root._setMountDir(dirCheck.dir, c.entries, c.real, c.inside);
                if (dirCheck.next) { const d = dirCheck.next; dirCheck.next = ""; Qt.callLater(() => root.setMountDir(d)); }
            }
        }
    }
    FileView {
        id: cfgFile
        path: Paths.configDir + "/" + root.account + ".json"
        watchChanges: true
        onFileChanged: reload()
        blockLoading: true // (setOption reads it again right before writing)
        printErrors: false
        onLoaded: { let o = {}; try { o = JSON.parse(text() || "{}") || {}; } catch (e) { o = {}; } root._readCfg(o); }
        onLoadFailed: root._readCfg({})
        onSaved: { const f = root._afterSave; root._afterSave = null; if (f) f(); root._saves.done(true); }
        onSaveFailed: err => {
            root._afterSave = null; root._saves.done(false);
            root.messageOk = false; root.messageAt = "top";
            root.message = I18n.tr("Không ghi được %1").arg(cfgFile.path);
        }
    }
    property var _afterSave: null
    // installed: at start, and again each time Settings opens (installed while the shell runs)
    Process {
        id: which
        running: true
        command: ["sh", "-c", root.spec.installed]
        onExited: code => { root.installed = code === 0; if (root.installed) { svcGet.running = true; buildCheckProc.running = true; } }
    }
    Connections {
        target: ShellState
        function onSettingsOpenChanged() {
            if (!ShellState.settingsOpen) return;
            if (!root.installed) which.running = true;
            else { svcGet.running = true; if (!updater.running) buildCheckProc.running = true; }
        }
    }
}
