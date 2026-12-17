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

// Lock screen: ext-session-lock (WlSessionLock) on every screen, unlocked by the user's password
// through PAM. It looks like the login screen: Settings → Login's background and widget layout
// (sddm/hoangducdt/layout.js) are shared with the SDDM theme.
// `lock preview` (IPC) shows the same screen in a normal window — no lock, Esc closes it.
Scope {
    id: root

    // ── shared state for every screen's surface ──
    property string message: ""
    property bool messageIsError: false
    property bool busy: false
    property int fails: 0
    property real waitUntil: 0
    property real waitTotal: 0        // the whole fail delay (ms), for the countdown bar (6.69)
    property real now: Date.now()
    readonly property int waitLeft: Math.max(0, Math.ceil((waitUntil - now) / 1000))
    property string pending: ""
    // the user's full name (passwd GECOS), for {name} in text widgets
    readonly property string realName: Paths.realName
    property bool previewing: false
    Timer { running: root.waitLeft > 0 || root.graceLeft > 0; interval: 250; repeat: true; onTriggered: root.now = Date.now() }
    // 6.128 (idle.lockGrace): after a lock that came by itself, a key, a click or a real pointer move
    // unlocks without the password until graceUntil (lib/lock.js); 0 = none
    readonly property int graceSec: Config.get("idle.lockGrace", 0)
    property real graceUntil: 0
    readonly property int graceLeft: LK.graceLeft(graceUntil, now)
    function graceInput(): bool {
        if (!ShellState.locked || graceUntil <= Date.now()) return false;
        graceUntil = 0;
        unlockNow();
        return true;
    }

    property string pamNote: ""       // a non-prompt PAM message this try (e.g. pam_faillock's lockout)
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

    // 6.69: unlocking first fades every surface out (LockSurface watches `leaving`), then drops the lock.
    // Theme.duration is 0 with reduce motion: the lock goes at once.
    property bool leaving: false
    function unlockNow(): void {
        if (leaving) return;
        leaving = true;
        leaveTimer.restart();
    }
    Timer { id: leaveTimer; interval: Theme.duration("expressiveSlowEffects"); onTriggered: { root.reset(); ShellState.locked = false; } }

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
            // keep what PAM said (pam_faillock: "account locked…") — a correct password would
            // otherwise look wrong while the account is locked
            root.message = root.pamNote ? root.pamNote : I18n.tr("Sai mật khẩu, thử lại");
            root.messageIsError = true;
        }
        onError: e => { root.busy = false; root.pending = ""; root.message = I18n.tr("Lỗi xác thực: ") + PamError.toString(e); root.messageIsError = true; }
    }

    // ── fingerprint (5.84): a second PAM conversation with the shell's own stack (assets/pam/sell-fprint,
    // pam_fprintd only) runs beside the password box while locked; whichever succeeds first unlocks.
    // lib/lock.js fprintStep decides when it scans. ──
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
        // pam_fprintd only informs ("Place your finger on …", "Failed to match fingerprint"); it never
        // asks for an answer — if a changed stack did, give up instead of hanging
        onPamMessage: if (responseRequired) root.fpEvent("error")
        onCompleted: result => {
            if (result === PamResult.Success) { if (pam.active) pam.abort(); root.unlockNow(); return; }
            root.fpEvent("nomatch");
        }
        onError: root.fpEvent("error")   // timeout, device busy / gone, PAM file missing
    }
    // is a finger enrolled? asked on every lock (enrolling one later needs no restart)
    Process {
        id: fpList
        command: Proc.run(["timeout", "10", "fprintd-list", Paths.user])
        stdout: StdioCollector { onStreamFinished: { root.fpEnrolled = F.parseList(text).fingers.length > 0; if (ShellState.locked) root.fpEvent("lock"); } }
    }
    // after resume the reader needs a moment before it can be claimed again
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

    // preview: the same screen in an ordinary overlay window on the focused screen
    PanelWindow {
        id: previewWin
        visible: root.previewing
        screen: Quickshell.screens.find(s => s.name === (Niri.focusedOutput ?? "")) ?? Quickshell.screens[0]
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
            screenName: previewWin.screen.name
            onClosePreview: root.previewing = false
        }
        // widget editor over the preview (Settings → Đăng nhập → Chỉnh widget)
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
    // ── locking by itself ──
    // after idle.lockMinutes without input (0 = never)
    IdleWatch {
        // the screen-off rules too: idle on, no caffeine, no media playing (if set), no fullscreen
        enabled: Idle.lockAfter > 0 && !ShellState.locked && Idle.active   // (on battery: idle.battery — 5.79)
        timeout: Math.max(1, Idle.lockAfter) * 60
        respectInhibitors: true
        onIsIdleChanged: if (isIdle) ShellState.lockIdle()   // (6.128: may have a grace)
    }
    // logind: `loginctl lock-session` on this session, and suspend (idle.lockBeforeSleep). A
    // sleep delay inhibitor is held while unlocked so the lock is up before the machine sleeps,
    // released once locked, taken again on wake.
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
                if (s === "sleep" || s === "wake") Hooks.fire(s, {});   // 6.84: the user's commands (not waited for)
                if (s === "sleep") ClipCrypt.save();   // 6.133.2: the encrypted clipboard history, before the machine sleeps
                if (s === "sleep" || s === "wake") Rgb.sleeping(s === "sleep");   // 6.143.3: RGB lights off while asleep
                if (s === "sleep" || s === "wake") root.graceUntil = 0;   // 6.128: never after sleeping
                if (s === "lock") ShellState.lock();
                else if (s === "sleep" && root.lockBeforeSleep) { ShellState.lock(); root.sleepState = G.sleepStep(root.sleepState, "sleep"); sleepFallback.restart(); }
                else if (s === "wake") { root.sleepState = G.sleepStep(root.sleepState, "wake"); ShellState.wokeAt = Date.now(); }
            }
        }
        onExited: { root.sleepState = G.sleepStep(root.sleepState, "restart"); relaunch.restart(); }
    }
    Timer { id: relaunch; interval: 3000; onTriggered: logind.running = true }
    // (lib/logind.js sleepStep: let go once the compositor confirms the lock, or after 2 s)
    property var sleepState: G.SLEEP0
    Connections {
        target: session
        function onSecureChanged() { if (session.secure && root.sleepState.pending) secured.restart(); }
    }
    Timer { id: secured; interval: 250; onTriggered: root.sleepState = G.sleepStep(root.sleepState, "secured") }
    Timer { id: sleepFallback; interval: 2000; onTriggered: root.sleepState = G.sleepStep(root.sleepState, "timeout") }
    Process {
        id: inhibit
        running: G.holdInhibitor(root.sleepState, root.lockBeforeSleep)
        // guarded twice: the inhibitor (holding the lock) and the sleep it waits on both die with the shell
        command: Proc.guarded(["systemd-inhibit", "--what=sleep", "--mode=delay", "--who=sell (qs -c hoangducdt)", "--why=lock the screen before sleep"].concat(Proc.guarded(["sleep", "infinity"])))
    }

    onPreviewingChanged: { if (!ShellState.locked) reset(); if (!previewing) layoutEditing = false; }
    function togglePreview(): void { if (!ShellState.locked) { layoutEditing = false; previewing = !previewing; } }
    // the preview with the widget editor on it
    property bool layoutEditing: false
    function editLayout(): void { if (!ShellState.locked) { layoutEditing = true; previewing = true; } }
    Connections {
        target: ShellState
        function onEditLockLayout() { root.editLayout(); }
    }

    // ── the lock survives a reload (PersistentProperties) and a restart (a runtime file read
    // at startup): an in-memory flag would unlock on any reload, and a restarted shell would draw
    // no password box over the compositor's lock ──
    readonly property string flagFile: Paths.runtimeDir + "/hoangducdt-locked"
    PersistentProperties { id: persist; reloadableId: "sell-lock"; property bool locked: false }
    FileView { id: flag; path: root.flagFile; blockLoading: true; printErrors: false }
    Connections {
        target: ShellState
        function onLockedChanged() {
            // a fade-out in flight must never drop a lock taken again meanwhile
            leaveTimer.stop();
            root.leaving = false;
            persist.locked = ShellState.locked;
            root.graceUntil = ShellState.locked ? LK.graceUntil(ShellState.lockReason, Date.now(), root.graceSec) : 0;
            if (root.graceUntil > 0) root.now = Date.now();
            if (ShellState.locked) { root.previewing = false; flag.setText("1"); if (root.fpOn) fpList.running = true; }
            else { root.fpEvent("unlock"); Quickshell.execDetached(["rm", "-f", root.flagFile]); }
        }
    }
    Component.onCompleted: if (persist.locked || flag.text().trim() === "1") ShellState.locked = true
}
