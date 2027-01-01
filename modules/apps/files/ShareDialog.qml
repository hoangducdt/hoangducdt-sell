import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../../lib/fileshare.js" as S
import "../../../lib/localsend.js" as LS
import "../../../lib/btsend.js" as B
import "../../../lib/proc.js" as Proc

Item {
    id: root
    FocusFence {}

    property var files: []
    property bool shown: false
    property var devices: []
    property var paired: []
    property string target: ""
    property real progress: 0
    property var lsResult: null
    property var btLeft: []
    property int btDone: 0
    property int btAll: 0
    property string btFail: ""
    readonly property bool sending: lsSender.running || btSender.running
    signal said(string text)
    signal closed()

    function open(list: var): void {
        files = list;
        shown = true;
        forceActiveFocus();
        if (!finder.running) {
            devices = [];
            finder.command = LS.discoverArgv(Quickshell.shellDir, LS.DISCOVER_SECONDS, "");
            finder.running = true;
        }
        if (!pairer.running) pairer.running = true;
    }
    function hide(): void { shown = false; closed(); }
    function notify(summary: string, body: string, icon: string): void {
        Quickshell.execDetached(Proc.notifyArgv(summary, body, { icon }));
    }
    function what(): string {
        const t = S.shareText(files);
        return t.one ? t.name : I18n.tr("%1 tệp").arg(t.count);
    }
    function sendLocal(dev: var): void {
        if (sending) return;
        const argv = LS.sendArgv(Quickshell.shellDir, dev, "", files);
        if (!argv) return;
        target = dev.alias || dev.ip;
        progress = 0;
        lsResult = null;
        lsSender.command = argv;
        lsSender.running = true;
    }
    function sendBt(dev: var): void {
        if (sending) return;
        const q = S.btQueue(dev.mac, files);
        if (!q.length) return;
        target = dev.name;
        btLeft = q;
        btAll = q.length;
        btDone = 0;
        btFail = "";
        progress = 0;
        notify(I18n.tr("Đang gửi qua Bluetooth"), I18n.tr("%1 → %2 — chấp nhận trên thiết bị").arg(what()).arg(target), "bluetooth");
        nextBt();
    }
    function nextBt(): void {
        const it = btLeft[0];
        const a = it ? B.argv(Quickshell.shellDir + "/scripts/bt-sendfile.sh", it.mac, it.file) : null;
        if (!a) return;
        btLeft = btLeft.slice(1);
        btSender.command = Proc.guarded(a);
        btSender.running = true;
    }
    function email(): void {
        const a = S.emailArgv(files);
        if (!a) return;
        Quickshell.execDetached(a);
        hide();
    }
    function stop(): void {
        btLeft = [];
        if (lsSender.running) lsSender.signal(15);
        if (btSender.running) btSender.signal(15);
    }

    visible: shown
    anchors.fill: parent
    z: 50
    Keys.onEscapePressed: if (!root.sending) hide()

    Process {
        id: finder
        stdout: SplitParser {
            onRead: line => {
                const r = LS.parseLine(line);
                if (r && r.t === "device") root.devices = LS.addDevice(root.devices, r);
            }
        }
    }
    Process {
        id: pairer
        command: S.pairedArgv()
        stdout: StdioCollector { id: pairedOut }
        onExited: root.paired = S.parsePaired(pairedOut.text)
    }
    Process {
        id: lsSender
        stdout: SplitParser {
            onRead: line => {
                const r = LS.parseLine(line);
                if (!r) return;
                if (r.t === "progress") root.progress = r.total > 0 ? r.sent / r.total : 1;
                else if (r.t === "done" || r.t === "error") root.lsResult = r;
            }
        }
        onExited: {
            const r = root.lsResult;
            if (r && r.t === "done") {
                root.notify(I18n.tr("Đã gửi tới %1").arg(root.target), root.what(), "document-send");
                root.said(I18n.tr("Đã gửi tới %1").arg(root.target));
                root.hide();
            } else {
                root.notify(I18n.tr("Không gửi được tới %1").arg(root.target), I18n.tr(LS.errorLabel(r ? r.code : "")), "dialog-error");
                root.said(I18n.tr("Không gửi được tới %1").arg(root.target));
            }
        }
    }
    Process {
        id: btSender
        stdout: StdioCollector { id: btOut }
        onExited: {
            const r = B.parse(btOut.text);
            if (r.ok) {
                root.btDone += 1;
                root.progress = root.btDone / Math.max(1, root.btAll);
                if (root.btLeft.length) { root.nextBt(); return; }
                root.notify(I18n.tr("Đã gửi qua Bluetooth"), root.what() + " → " + root.target, "bluetooth");
                root.said(I18n.tr("Đã gửi qua Bluetooth"));
                root.hide();
                return;
            }
            root.btLeft = [];
            const why = r.reason ? I18n.tr(B.REASONS[r.reason]) : r.text || I18n.tr("Gửi không thành công");
            root.notify(I18n.tr("Không gửi được qua Bluetooth"), why, "bluetooth_disabled");
            root.said(I18n.tr("Không gửi được qua Bluetooth") + ": " + why);
        }
    }

    Rectangle { anchors.fill: parent; color: Theme.colors.m3scrim; opacity: 0.32 }
    MouseArea { anchors.fill: parent; onClicked: if (!root.sending) root.hide() }
    StyledRect {
        anchors.centerIn: parent
        width: Math.min(420, parent.width - Theme.spacing.large * 2)
        height: Math.min(parent.height - Theme.spacing.large * 2, body.implicitHeight + Theme.padding.large * 2)
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainerHigh
        clip: true
        MouseArea { anchors.fill: parent }
        ColumnLayout {
            id: body
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.large }
            spacing: Theme.spacing.small
            StyledText { text: I18n.tr("Chia sẻ"); size: "larger"; font.weight: Font.Medium }
            StyledText { Layout.fillWidth: true; text: root.what(); color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideMiddle; marquee: false }
            ColumnLayout {
                visible: root.sending
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                StyledText { Layout.fillWidth: true; text: I18n.tr("Đang gửi tới %1…").arg(root.target); wrapMode: Text.Wrap; marquee: false }
                Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: 4
                    radius: 2
                    color: Theme.colors.m3surfaceContainerHighest
                    Rectangle { width: parent.width * root.progress; height: parent.height; radius: 2; color: Theme.colors.m3primary }
                }
                Chip { Layout.alignment: Qt.AlignRight; text: I18n.tr("Dừng"); onClicked: root.stop() }
            }
            ColumnLayout {
                visible: !root.sending
                Layout.fillWidth: true
                spacing: 2
                StyledText { text: I18n.tr("Thiết bị gần đây (LocalSend)"); size: "small"; color: Theme.colors.m3primary }
                Repeater {
                    model: root.devices
                    MenuRow {
                        required property var modelData
                        icon: LS.iconOf(modelData.deviceType)
                        label: modelData.alias + (modelData.deviceModel ? " · " + modelData.deviceModel : "")
                        onActivated: root.sendLocal(modelData)
                    }
                }
                MenuRow {
                    icon: finder.running ? "hourglass_empty" : "refresh"
                    dim: finder.running
                    label: finder.running ? I18n.tr("Đang tìm thiết bị LocalSend…") : root.devices.length ? I18n.tr("Tìm lại") : I18n.tr("Không thấy thiết bị nào — tìm lại")
                    onActivated: if (!finder.running) root.open(root.files)
                }
                StyledText { visible: root.paired.length > 0; text: I18n.tr("Bluetooth"); size: "small"; color: Theme.colors.m3primary }
                Repeater {
                    model: root.paired
                    MenuRow {
                        required property var modelData
                        icon: "bluetooth"
                        label: modelData.name
                        onActivated: root.sendBt(modelData)
                    }
                }
                StyledText { text: I18n.tr("Khác"); size: "small"; color: Theme.colors.m3primary }
                MenuRow { icon: "mail"; label: I18n.tr("Gửi qua email"); onActivated: root.email() }
            }
            Chip { Layout.alignment: Qt.AlignRight; visible: !root.sending; text: I18n.tr("Đóng"); onClicked: root.hide() }
        }
    }
}
