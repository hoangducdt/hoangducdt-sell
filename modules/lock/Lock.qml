import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Services.Pam
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/lock.js" as LK
import "../../lib/fprint.js" as F
import "../../lib/logind.js" as G
import "../../lib/proc.js" as Proc

Scope {
    id: root

    property string message: ""
    property bool messageIsError: false
    property bool busy: false
    property int fails: 0
    property real waitUntil: 0
    property real waitTotal: 0
    property real now: Date.now()
    readonly property int waitLeft: Math.max(0, Math.ceil((waitUntil - now) / 1000))
    property string pending: ""
    readonly property string realName: Paths.realName
    property bool previewing: false
    Timer { running: root.waitLeft > 0 || root.graceLeft > 0; interval: 250; repeat: true; onTriggered: root.now = Date.now() }
    readonly property int graceSec: Config.get("idle.lockGrace", 0)
    property real graceUntil: 0
    readonly property int graceLeft: LK.graceLeft(graceUntil, now)
    function graceInput(): bool {
        if (!ShellState.locked || graceUntil <= Date.now()) return false;
        graceUntil = 0;
        unlockNow();
        return true;
    }

    property string pamNote: ""
    function submit(pw: string): void {
        if (previewing && !ShellState.locked) { message = I18n.tr("Xem trước — mật khẩu không được kiểm tra (Esc để đóng)"); messageIsError = false; return; }
        if (busy || leaving || !pw) return;
        now = Date.now();
        if (waitLeft > 0) return;
        busy = true;
        message = "";
        pamNote = "";
        pending = pw;
        if (!pam.start()) { busy = false; pending = ""; message = I18n.tr("Không kiểm tra được mật khẩu — thử lại hoặc khởi động lại máy"); messageIsError = true; }
    }
    function reset(): void { message = ""; busy = false; fails = 0; waitUntil = 0; waitTotal = 0; pending = ""; leaving = false; }

    property bool leaving: false
    function unlockNow(): void {
        if (leaving) return;
        leaving = true;
        leaveTimer.restart();
    }
    Timer { id: leaveTimer; interval: Theme.duration("expressiveSlowEffects"); onTriggered: { root.reset(); ShellState.locked = false; } }

    property real lockedUptime: 0
    readonly property string markPath: LK.markPath(Quickshell.env("XDG_SESSION_ID"))
    FileView { id: uptimeFile; path: "/proc/uptime"; blockAllReads: true; printErrors: false }
    function uptime(): real { uptimeFile.reload(); return LK.uptime(uptimeFile.text()); }
    FileView {
        id: mark
        path: root.markPath
        printErrors: false
        watchChanges: root.markPath !== ""
        onFileChanged: reload()
        onLoaded: if (ShellState.locked && LK.signedInAgain(text(), root.lockedUptime, root.uptime())) root.unlockNow()
    }

    PamContext {
        id: pam
        config: "login"
        onPamMessage: {
            if (responseRequired) { respond(root.pending); root.pending = ""; }
            else if (message) { root.pamNote = message; root.message = message; root.messageIsError = messageIsError; }
        }
        onCompleted: result => {
            root.busy = false;
            root.pending = "";
            if (result === PamResult.Success) { root.unlockNow(); return; }
            root.fails++;
            root.now = Date.now();
            root.waitTotal = LK.failDelay(root.fails) * 1000;
            root.waitUntil = root.now + root.waitTotal;
            root.message = root.pamNote ? root.pamNote : I18n.tr("Sai mật khẩu, thử lại");
            root.messageIsError = true;
        }
        onError: e => { root.busy = false; root.pending = ""; root.message = I18n.tr("Lỗi xác thực: ") + PamError.toString(e); root.messageIsError = true; }
    }

    readonly property bool fpOn: Config.get("idle.lockFingerprint", true)
    property bool fpEnrolled: false
    property var fp: LK.FP0
    readonly property bool fpAvailable: fpOn && fpEnrolled && ShellState.locked
    readonly property bool fpScanning: fprint.active
    readonly property string fpText: !fpAvailable ? ""
        : fpScanning ? (fprint.messageIsError ? I18n.tr("Không khớp vân tay, thử lại") : I18n.tr("Chạm cảm biến vân tay để mở khoá"))
        : fp.note === "nomatch" ? I18n.tr("Không khớp vân tay — chạm biểu tượng để thử lại, hoặc nhập mật khẩu")
        : fp.note === "limit" ? I18n.tr("Sai vân tay quá nhiều lần — nhập mật khẩu")
        : I18n.tr("Chạm biểu tượng vân tay để quét")
    function fpEvent(ev: string): void {
        fp = LK.fprintStep(fp, ev, { enabled: fpOn, enrolled: fpEnrolled });
        if (fp.run && ShellState.locked) { if (!fprint.active && !fprint.start()) fp = LK.fprintStep(fp, "error", {}); }
        else if (fprint.active) fprint.abort();
    }
    function fpRetry(): void { fpEvent("retry"); }
    PamContext {
        id: fprint
        configDirectory: Quickshell.shellDir + "/assets/pam"
        config: "sell-fprint"
        onPamMessage: if (responseRequired) root.fpEvent("error")
        onCompleted: result => {
            if (result === PamResult.Success) { if (pam.active) pam.abort(); root.unlockNow(); return; }
            root.fpEvent("nomatch");
        }
        onError: root.fpEvent("error")
    }
    Process {
        id: fpList
        command: Proc.run(["timeout", "10", "fprintd-list", Paths.user])
        stdout: StdioCollector { onStreamFinished: { root.fpEnrolled = F.parseList(text).fingers.length > 0; if (ShellState.locked) root.fpEvent("lock"); } }
    }
    Timer { id: fpWake; interval: 1500; onTriggered: if (ShellState.locked) root.fpEvent("wake") }
    Connections {
        target: ShellState
        function onWokeAtChanged() { if (ShellState.locked && root.fpOn) fpWake.restart(); }
    }

    WlSessionLock {
        id: session
        locked: ShellState.locked
        onLockedChanged: if (locked) root.reset()
        WlSessionLockSurface {
            color: "black"
            LockSurface { anchors.fill: parent; ctl: root; screenName: screen?.name ?? "" }
        }
    }

    PanelWindow {
        id: previewWin
        visible: root.previewing
        readonly property string focusedOutput: Niri.focusedOutput ?? ""
        property string pinnedOutput: ""
        onFocusedOutputChanged: if (!visible) pinnedOutput = focusedOutput
        onVisibleChanged: if (!visible) pinnedOutput = focusedOutput
        screen: Quickshell.screens.find(s => s.name === pinnedOutput) ?? Quickshell.screens[0]
        anchors { top: true; bottom: true; left: true; right: true }
        exclusionMode: ExclusionMode.Ignore
        WlrLayershell.namespace: "sell-lock-preview"
        WlrLayershell.layer: WlrLayer.Overlay
        WlrLayershell.keyboardFocus: root.previewing ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
        color: "black"
        LockSurface {
            id: previewSurf
            anchors.fill: parent
            ctl: root
            preview: true
            shown: root.previewing
            interactive: !root.layoutEditing
            layoutOverride: editorLoader.item?.draft ?? null
            screenName: previewWin.screen ? previewWin.screen.name : ""
            onClosePreview: root.previewing = false
        }
        Loader {
            id: editorLoader
            anchors.fill: parent
            active: root.previewing && root.layoutEditing
            focus: active
            sourceComponent: LockLayoutEditor {
                surface: previewSurf
                focus: true
                Keys.onEscapePressed: root.previewing = false
                onDone: root.previewing = false
            }
        }
    }
    IdleWatch {
        enabled: Idle.lockAfter > 0 && !ShellState.locked && Idle.active
        timeout: Math.max(1, Idle.lockAfter) * 60
        respectInhibitors: true
        onIsIdleChanged: if (isIdle) ShellState.lockIdle()
    }
    property string mySession: ""
    readonly property bool lockBeforeSleep: Config.get("idle.lockBeforeSleep", true)
    Process {
        running: true
        command: Proc.run(["gdbus", "call", "--system", "--dest", "org.freedesktop.login1", "--object-path", "/org/freedesktop/login1",
                  "--method", "org.freedesktop.login1.Manager.GetSession", Quickshell.env("XDG_SESSION_ID") ?? ""])
        stdout: StdioCollector { onStreamFinished: root.mySession = G.sessionPath(text) }
    }
    Process {
        id: logind
        running: true
        command: Proc.guarded(["gdbus", "monitor", "--system", "--dest", "org.freedesktop.login1"])
        stdout: SplitParser {
            onRead: line => {
                const s = G.signal(line, root.mySession);
                if (s === "sleep" || s === "wake") Hooks.fire(s, {});
                if (s === "sleep") ClipCrypt.save();
                if (s === "sleep" || s === "wake") Rgb.sleeping(s === "sleep");
                if (s === "sleep" || s === "wake") MediaPause.event(s);
                if (s === "sleep" || s === "wake") root.graceUntil = 0;
                if (s === "lock") ShellState.lock();
                else if (s === "sleep" && root.lockBeforeSleep) { ShellState.lock(); root.sleepState = G.sleepStep(root.sleepState, "sleep"); sleepFallback.restart(); }
                else if (s === "sleep" && MediaPause.on) { root.sleepState = G.sleepStep(root.sleepState, "sleep"); secured.restart(); }
                else if (s === "wake") { root.sleepState = G.sleepStep(root.sleepState, "wake"); ShellState.wokeAt = Date.now(); }
            }
        }
        property var plan: ({ fails: 0 })
        property real since: Date.now()
        onStarted: since = Date.now()
        onExited: {
            root.sleepState = G.sleepStep(root.sleepState, "restart");
            plan = Proc.restartPlan({ fails: plan.fails, since }, Date.now(), { base: 3000, cap: 300000 });
            relaunch.interval = plan.delay;
            relaunch.restart();
        }
    }
    Timer { id: relaunch; onTriggered: logind.running = true }
    property var sleepState: G.SLEEP0
    Connections {
        target: session
        function onSecureChanged() { ShellState.lockSecure = session.secure; if (session.secure && root.sleepState.pending) secured.restart(); }
    }
    Timer { id: secured; interval: 250; onTriggered: root.sleepState = G.sleepStep(root.sleepState, "secured") }
    Timer { id: sleepFallback; interval: 2000; onTriggered: root.sleepState = G.sleepStep(root.sleepState, "timeout") }
    Process {
        id: inhibit
        running: G.holdInhibitor(root.sleepState, root.lockBeforeSleep || MediaPause.on)
        command: Proc.guarded(["systemd-inhibit", "--what=sleep", "--mode=delay", "--who=sell (qs -c hoangducdt)", "--why=lock the screen / pause media before sleep"].concat(Proc.guarded(["sleep", "infinity"])))
    }

    onPreviewingChanged: { if (!ShellState.locked) reset(); if (!previewing) layoutEditing = false; }
    function togglePreview(): void { if (!ShellState.locked) { layoutEditing = false; previewing = !previewing; } }
    property bool layoutEditing: false
    function editLayout(): void { if (!ShellState.locked) { layoutEditing = true; previewing = true; } }
    Connections {
        target: ShellState
        function onEditLockLayout() { root.editLayout(); }
    }

    readonly property string flagFile: Paths.runtimeDir + "/hoangducdt-locked"
    PersistentProperties { id: persist; reloadableId: "sell-lock"; property bool locked: false }
    FileView { id: flag; path: root.flagFile; blockLoading: true; printErrors: false }
    Connections {
        target: ShellState
        function onLockedChanged() {
            leaveTimer.stop();
            root.leaving = false;
            persist.locked = ShellState.locked;
            root.graceUntil = ShellState.locked ? LK.graceUntil(ShellState.lockReason, Date.now(), root.graceSec) : 0;
            if (root.graceUntil > 0) root.now = Date.now();
            if (ShellState.locked) { root.lockedUptime = root.uptime(); root.previewing = false; flag.setText("1"); if (root.fpOn) fpList.running = true; }
            else { root.fpEvent("unlock"); Quickshell.execDetached(["rm", "-f", root.flagFile]); }
        }
    }
    Component.onCompleted: if (persist.locked || flag.text().trim() === "1") ShellState.locked = true
}
