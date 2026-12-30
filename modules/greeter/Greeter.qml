import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components
import "../lock"
import "../osk"
import "../../lib/greeter.js" as G
import "../../lib/osk.js" as O
import "../../lib/proc.js" as Proc
import "../../sddm/hoangducdt/layout.js" as LL

Scope {
    id: root

    readonly property string runDir: Quickshell.env("SELL_LOGIN_RUN") || "/run"
    readonly property bool basic: Quickshell.env("SELL_LOGIN_MODE") === "basic"
    property var info: ({ users: [], sessions: [], last: {}, ended: "", reason: "", canLeave: false, host: "" })
    property string userName: ""
    property string session: ""
    property bool typedName: false
    readonly property var person: info.users.find(u => u.name === userName) ?? null
    readonly property string realName: person?.full || userName
    readonly property string avatarFile: person?.icon || "/nonexistent"
    readonly property string submitLabel: I18n.tr("Đăng nhập")
    readonly property bool plainVideo: true

    property var talk: G.START
    readonly property bool busy: talk.phase === "waiting"
    readonly property string prompt: talk.phase === "prompt" ? talk.prompt : ""
    readonly property bool promptHidden: talk.phase !== "prompt" || talk.hidden
    property string ownMessage: ""
    property bool ownError: false
    readonly property string message: talk.note || ownMessage
    readonly property bool messageIsError: talk.note ? talk.noteIsError : ownError
    property int fails: 0
    property bool leaving: false
    property bool shown: true
    Timer {
        id: stillHere
        interval: 15000
        onTriggered: { root.shown = false; root.leaving = false; root.shown = true; root.tell({ type: "drawn" }); }
    }
    readonly property int waitLeft: 0
    readonly property int graceLeft: 0
    readonly property real waitUntil: 0
    readonly property real waitTotal: 0
    readonly property real now: 0
    function graceInput(): bool { return false; }

    readonly property var sayings: ({
        wrong: I18n.tr("Sai mật khẩu, thử lại"),
        locked: I18n.tr("Thử sai quá nhiều lần — đợi một lúc rồi thử lại"),
        expired: I18n.tr("Tài khoản đã hết hạn"),
        session: I18n.tr("Phiên này không còn trên máy — chọn phiên khác"),
        account: I18n.tr("Tài khoản này không đăng nhập được ở đây"),
        back: I18n.tr("Không có phiên nào để quay lại")
    })
    function say(text: string, isError: bool): void { ownMessage = text; ownError = isError; }

    function submit(text: string): void {
        if (leaving || !userName) return;
        const r = G.submit(talk, userName, session, text);
        if (!r.open && !r.send.length) return;
        say("", false);
        if (r.open) {
            tell({ type: "chosen", user: userName, session: session });
            queue = r.send;
            talk = r.st;
            pam.connected = true;
        } else {
            talk = r.st;
            send(r.send);
        }
    }
    property var queue: []
    function send(lines: var): void {
        for (const l of lines) pam.write(l + "\n");
        pam.flush();
    }
    function ended(end: string, why: string, note: string): void {
        if (!end) return;
        pam.connected = false;
        if (end !== "lost") tell({ type: "answered" });
        if (end === "done") { leaving = true; stillHere.restart(); say("", false); return; }
        fails++;
        say(end === "lost" ? I18n.tr("Phần đăng nhập không trả lời, thử lại") : note || sayings[G.reason(why)] || why, true);
    }
    function leave(): void {
        if (talk.phase === "prompt") { pam.connected = false; talk = G.START; say("", false); }
        else if (talk.phase === "idle") back();
    }
    function back(): void {
        if (!info.canLeave || talk.phase !== "idle") return;
        talk = Object.assign({}, G.START, { phase: "waiting" });
        queue = [":back"];
        pam.connected = true;
    }
    function pick(name: string): void {
        if (talk.phase !== "idle") return;
        userName = name;
        typedName = !info.users.some(u => u.name === name);
        session = G.pickSession(info, name);
        say("", false);
    }

    Socket {
        id: pam
        path: root.runDir + "/sell-login-pam.sock"
        parser: SplitParser {
            onRead: text => {
                const r = G.line(root.talk, text);
                root.talk = r.st;
                if (r.send.length) root.send(r.send);
                root.ended(r.end, r.reason ?? "", r.note ?? "");
            }
        }
        onConnectionStateChanged: {
            if (connected) { root.send(root.queue); root.queue = []; }
            else { const r = G.closed(root.talk); root.talk = r.st; root.ended(r.end, "", ""); }
        }
        onError: { const r = G.closed(root.talk); root.talk = r.st; root.ended(r.end, "", ""); }
    }

    function tell(o: var): void { if (service.connected) { service.write(JSON.stringify(o) + "\n"); service.flush(); } }
    Socket {
        id: service
        path: root.runDir + "/sell-login/greeter.sock"
        connected: true
        parser: SplitParser {
            onRead: text => {
                const s = G.parseState(text);
                if (!s) return;
                root.info = s;
                if (root.talk.phase !== "idle" || root.leaving) return;
                root.pick(root.typedName && root.userName ? root.userName : G.pickUser(s, root.userName));
                if (s.ended) root.say(I18n.tr("Phiên của %1 vừa thoát ngay sau khi mở").arg(s.ended), true);
            }
        }
        onConnectionStateChanged: if (connected) { if (root.painted) root.tell({ type: "drawn" }); } else retry.restart()
        onError: retry.restart()
    }
    Timer { id: retry; interval: 1000; onTriggered: service.connected = true }
    property bool painted: false
    onPaintedChanged: tell({ type: "drawn" })

    function power(id: string): void {
        if (powerProc.running || !["suspend", "reboot", "poweroff"].includes(id)) return;
        powerProc.command = ["systemctl", "--no-ask-password", id];
        powerProc.running = true;
    }
    Process {
        id: powerProc
        onExited: code => { if (code !== 0) root.say(root.info.canLeave ? I18n.tr("Còn người đang đăng nhập — họ cần thoát phiên trước") : I18n.tr("Máy từ chối lệnh này"), true); }
    }

    readonly property Component cardTop: Component {
        CenteredFlow {
            id: people
            visible: root.info.users.length > 1 || root.typedName
            Repeater {
                model: root.info.users
                Chip {
                    required property var modelData
                    text: modelData.full
                    icon: modelData.signedIn ? "lock_person" : "person"
                    tooltip: modelData.signedIn ? I18n.tr("Đang đăng nhập — nhập mật khẩu để quay lại phiên") : ""
                    maxWidth: people.width
                    selected: modelData.name === root.userName
                    onClicked: root.pick(modelData.name)
                }
            }
        }
    }
    readonly property Component cardBottom: Component {
        CenteredFlow {
            id: tools
            Chip {
                visible: LoginTheme.opts.buttons.session && root.info.sessions.length > 1 && !(root.person?.signedIn ?? false)
                icon: "desktop_windows"
                text: root.session === G.SAFE ? I18n.tr("Phiên an toàn") : root.info.sessions.find(x => x.id === root.session)?.name ?? ""
                tooltip: I18n.tr("Bấm để đổi phiên")
                maxWidth: tools.width
                onClicked: if (root.talk.phase === "idle") root.session = G.step(root.info.sessions.map(x => x.id), root.session, 1)
            }
            Chip {
                icon: "keyboard_alt"
                visible: LoginTheme.opts.buttons.keyboard
                tooltip: I18n.tr("Bàn phím ảo")
                selected: Osk.open
                onClicked: Osk.toggle()
            }
            Chip {
                visible: root.info.canLeave
                icon: "arrow_back"
                text: I18n.tr("Quay lại phiên")
                onClicked: root.back()
            }
        }
    }

    property var focused: null
    Component.onCompleted: Osk.sink = (key, mods) => {
        const input = root.focused;
        if (!input) return;
        const edit = O.edit(key, mods);
        if (edit.insert) input.insert(input.cursorPosition, edit.insert);
        else if (edit.act === "erase" && input.cursorPosition > 0) input.remove(input.cursorPosition - 1, input.cursorPosition);
        else if (edit.act === "accept") input.accepted();
        else if (edit.act === "clear") input.text = "";
    }
    LazyLoader { active: Osk.open; OskPanel {} }

    Variants {
        model: Quickshell.screens
        PanelWindow {
            id: win
            required property var modelData
            screen: modelData
            anchors { top: true; bottom: true; left: true; right: true }
            exclusionMode: ExclusionMode.Ignore
            WlrLayershell.namespace: "sell-greeter"
            WlrLayershell.layer: WlrLayer.Top
            WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
            color: "black"
            LockSurface {
                id: surface
                Connections {
                    target: surface.Window.window
                    enabled: !root.painted
                    function onFrameSwapped() { root.painted = true; }
                }
                readonly property var typing: Window.activeFocusItem
                onTypingChanged: if (typing && typing.echoMode !== undefined) root.focused = typing
                anchors.fill: parent
                ctl: root
                shown: root.shown
                screenName: win.modelData.name
                coverBottom: Osk.open && Osk.panelOutput === win.modelData.name ? Osk.panelHeight : 0
                layoutOverride: G.layoutFor(LoginTheme.opts.layout ?? LL.fromLegacy(LoginTheme.opts), LL.SDDM_TYPES)
            }
        }
    }
}
