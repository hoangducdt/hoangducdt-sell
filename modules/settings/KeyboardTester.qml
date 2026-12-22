import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/inputtest.js" as T

ColumnLayout {
    id: root
    spacing: Theme.spacing.small

    property bool on: false
    property var st: T.STATE0
    readonly property bool aloneWanted: Config.get("inputTest.keyboardAlone", true)
    readonly property var others: T.others(st)
    readonly property string bounces: T.bounces(st, k => T.keyName(Number(k)))
    function start(): void { on = true; catcher.forceActiveFocus(); }
    function stop(): void { on = false; st = T.letGo(st); catcher.focus = false; }
    onVisibleChanged: if (!visible) stop()

    ShortcutInhibitor {
        id: inhibitor
        window: root.QsWindow.window
        enabled: root.on && root.aloneWanted
    }
    Timer { interval: 2000; running: root.on && root.st.held.length === 1 && root.st.held[0] === 1; onTriggered: root.stop() }

    RowLayout {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Chip {
            text: root.on ? I18n.tr("Dừng thử") : I18n.tr("Bắt đầu thử"); icon: root.on ? "stop" : "play_arrow"
            selected: root.on
            onClicked: root.on ? root.stop() : root.start()
        }
        Chip {
            text: I18n.tr("Chỉ gửi cho phần thử"); icon: inhibitor.active ? "lock" : "lock_open"
            selected: root.aloneWanted
            onClicked: { Config.set("inputTest.keyboardAlone", !root.aloneWanted); if (root.on) catcher.forceActiveFocus(); }
        }
        Chip {
            visible: root.st.last !== null
            text: I18n.tr("Xoá kết quả"); icon: "restart_alt"
            onClicked: { root.st = T.STATE0; if (root.on) catcher.forceActiveFocus(); }
        }
    }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: !root.on ? I18n.tr("Bấm vào bàn phím bên dưới để bắt đầu")
            : I18n.tr("Giữ Esc 2 giây để dừng") + " · "
              + (inhibitor.active ? I18n.tr("Phím tắt của niri và shell đang tạm ngừng") : I18n.tr("Phím tắt của niri và shell vẫn chạy"))
    }

    Item {
        id: catcher
        readonly property real unit: Math.min(38, width / T.WIDTH)
        Layout.fillWidth: true
        Layout.preferredHeight: unit * T.HEIGHT
        onActiveFocusChanged: if (!activeFocus && root.on) root.stop()
        Keys.onShortcutOverride: e => e.accepted = root.on
        Keys.onPressed: e => take(e, true)
        Keys.onReleased: e => take(e, false)
        function take(e: var, down: bool): void {
            if (!root.on) return;
            e.accepted = true;
            if (!e.isAutoRepeat) root.st = T.step(root.st, T.evdev(e.nativeScanCode), down, Date.now());
        }
        MouseArea { anchors.fill: parent; cursorShape: root.on ? Qt.ArrowCursor : Qt.PointingHandCursor; onClicked: root.start() }
        Repeater {
            model: T.KEYS
            Rectangle {
                id: cap
                required property var modelData
                readonly property bool down: root.st.held.includes(modelData.code)
                readonly property bool seen: root.st.count[modelData.code] > 0
                x: modelData.x * catcher.unit; y: modelData.y * catcher.unit
                width: modelData.w * catcher.unit - 2; height: modelData.h * catcher.unit - 2
                radius: 4
                opacity: root.on || seen ? 1 : 0.6
                color: down ? Theme.colors.m3primary : seen ? Qt.alpha(Theme.colors.m3primary, 0.3) : Qt.alpha(Theme.colors.m3onSurface, 0.1)
                border.width: root.st.bounce[modelData.code] ? 2 : 0
                border.color: Theme.colors.m3error
                StyledText {
                    anchors.centerIn: parent
                    animateColor: false
                    width: Math.min(implicitWidth, parent.width - 2)
                    fontSizeMode: Text.HorizontalFit; minimumPixelSize: 5
                    text: cap.modelData.label
                    font.pixelSize: Math.max(7, catcher.unit * 0.34)
                    color: cap.down ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface
                }
            }
        }
    }
    StyledText {
        visible: root.st.last !== null
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: root.st.last === null ? "" : I18n.tr("Phím cuối: %1 (mã %2)").arg(T.keyName(root.st.last)).arg(root.st.last)
            + " · " + I18n.tr("Đang giữ %1, nhiều nhất %2").arg(root.st.held.length).arg(root.st.most)
            + " · " + I18n.tr("Đã thử %1 / %2 phím").arg(T.boardSeen(root.st)).arg(T.KEYS.length)
            + (root.others.length ? " · " + I18n.tr("Phím khác: %1").arg(root.others.map(T.keyName).join(", ")) : "")
    }
    StyledText {
        visible: root.bounces !== ""
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
        text: I18n.tr("Có thể bị nhấn đúp (nhấn lại trong %1 ms): %2").arg(T.BOUNCE_MS).arg(root.bounces)
    }
}
