pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.config
import qs.theme
import "../lib/login-manager.js" as M
import "../lib/login-look.js" as S

Singleton {
    id: root

    readonly property string scripts: Quickshell.shellDir + "/scripts"
    readonly property string buildDir: Paths.cacheDir + "/login-stage"
    readonly property string lookDir: Paths.cacheDir + "/login-look"
    property var status: M.parseStatus("")
    property bool helper: false
    property int here: 0
    property string busy: ""
    property string message: ""
    property bool messageOk: true
    property string warned: ""
    readonly property string state: M.stateOf(status, here)
    readonly property var actions: M.actions(state, status)

    readonly property string stateText: ({
        absent: I18n.tr("Chưa cài; máy đang dùng màn đăng nhập khác"),
        off: I18n.tr("Đã cài, chưa bật"),
        onNext: I18n.tr("Đã bật, dùng từ lần khởi động máy sau"),
        on: I18n.tr("Đang dùng"),
        offNext: status.other ? I18n.tr("Đã tắt, máy trở về màn đăng nhập cũ từ lần khởi động sau") : I18n.tr("Đã tắt; lần khởi động sau đăng nhập bằng chữ vì máy không có màn đăng nhập nào khác"),
        outdated: I18n.tr("Có bản mới hơn đi kèm shell"),
        reverted: status.byhand ? I18n.tr("Đang dùng bản trước, do bạn chọn") : I18n.tr("Bản mới bị lỗi hai lần liền nên máy đã tự quay về bản trước")
    })[state]

    readonly property string backgroundName: { const bg = LoginTheme.source(); return bg.src ? M.backgroundName(bg.name) : ""; }
    property string shownConfig: ""
    property string shownColors: ""
    readonly property bool pending: status.look && (otherPicture || S.pending(shownConfig, shownColors, Config.user, Theme.scheme, backgroundName))
    readonly property var pictureCheck: S.backgroundCheck(backgroundName, LoginTheme.source().src)
    property bool otherPicture: false
    onPictureCheckChanged: _comparePicture()

    function refresh(): void { reader.rerun(); lookConfig.reload(); lookColors.reload(); _comparePicture(); }
    function _comparePicture(): void { if (pictureCheck.length > 0) picture.rerun(); else otherPicture = false; }
    function run(action: string): void {
        if (busy !== "") return;
        if (!helper) {
            messageOk = false;
            message = I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1").arg(scripts + "/install.sh --groups login");
            return;
        }
        busy = action;
        warned = "";
        messageOk = true;
        message = action === "install" ? I18n.tr("Đang biên dịch…") : I18n.tr("Đang chuẩn bị…");
        if (action === "install") _next(["bash", scripts + "/login-build.sh", buildDir], () => _root(["install", buildDir], () => _look()));
        else if (action === "look") _look();
        else _root([action], () => _done(true, ""));
    }
    function setAutologin(on: bool): void {
        if (busy !== "" || !helper) return;
        busy = "autologin";
        warned = "";
        _root(["autologin", on ? M.sessionId(Quickshell.env("DESKTOP_SESSION")) : ""], () => _done(true, ""));
    }
    function _look(): void {
        const bg = LoginTheme.source(), name = backgroundName;
        const kb = (Config.get("niri.input", undefined) ?? {}).keyboard;
        const face = (Config.get("general.avatar", "") || Paths.home + "/.face").replace(/^~(?=\/)/, Paths.home);
        _next(["bash", scripts + "/login-look.sh", lookDir, Paths.configFile, Paths.colorsFile, name ? bg.src : "", name, face, Theme.fontFamily,
            M.keyboardLines(kb, NiriConf.flag("input.keyboard.numlock").on === true)], () => _root(["look", lookDir], () => _done(true, "")));
    }
    function _root(args: var, then: var): void {
        message = I18n.tr("Đang cài (cần xác thực)…");
        _next(["pkexec", M.HELPER].concat(args), then);
    }
    function _next(argv: var, then: var): void {
        runner.then = then;
        runner.ended = false;
        runner.command = argv;
        runner.running = true;
    }
    function _done(ok: bool, text: string): void {
        messageOk = ok;
        message = !ok ? text : warned ? I18n.tr("Xong, nhưng có cảnh báo: %1").arg(warned) : I18n.tr("Xong");
        busy = "";
        refresh();
    }

    Component.onCompleted: refresh()
    FileView { path: Quickshell.shellDir + "/login/VERSION"; printErrors: false; onLoaded: root.here = parseInt(text(), 10) || 0 }
    FileView { id: lookConfig; path: S.LOOK_DIR + "/config.json"; printErrors: false; onLoaded: root.shownConfig = text(); onLoadFailed: root.shownConfig = "" }
    FileView { id: lookColors; path: S.LOOK_DIR + "/colors.json"; printErrors: false; onLoaded: root.shownColors = text(); onLoadFailed: root.shownColors = "" }
    RerunProcess {
        id: reader
        command: ["sh", "-c", '[ -x "$1" ] && echo helper=1 && "$1" status && echo "want=$(bash "$2" --want)"', "sh", M.HELPER, root.scripts + "/login-build.sh"]
        stdout: StdioCollector {
            onStreamFinished: {
                root.helper = /^helper=1$/m.test(text);
                root.status = M.parseStatus(text);
            }
        }
    }
    RerunProcess { id: picture; command: root.pictureCheck; onExited: code => root.otherPicture = code === 1 }
    Process {
        id: runner
        property var then: null
        property bool ended: false
        stdout: StdioCollector { id: said }
        stderr: StdioCollector { id: complained }
        onExited: code => {
            ended = true;
            const then = runner.then, why = (complained.text.trim() || said.text.trim()).split("\n").pop();
            if (code === 0) root.warned = M.warning(complained.text) || root.warned;
            Qt.callLater(() => {
                if (code === 0) then();
                else root._done(false, code === 126 ? I18n.tr("Đã huỷ xác thực") : code === 127 ? I18n.tr("Không được cấp quyền: ") + why : I18n.tr("Lỗi: ") + why);
            });
        }
        onRunningChanged: if (!running && root.busy !== "" && !ended) root._done(false, I18n.tr("Không chạy được lệnh"))
    }
}
