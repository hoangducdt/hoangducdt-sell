import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/inputtest.js" as T

ColumnLayout {
    id: root
    spacing: Theme.spacing.small

    property bool on: false
    property var st: T.STATE0
    property var wheel: T.WHEEL0
    property int doubles: 0
    property var doubleGap: null
    property var dpi: T.DPI0
    property bool counted: false
    onOnChanged: {
        if (on === counted) return;
        counted = on;
        MouseDpi.testers += on ? 1 : -1;
        if (on) dpi = Object.assign({}, dpi, { access: MouseDpi.last.access, now: MouseDpi.last.now });
    }
    Component.onDestruction: if (counted) MouseDpi.testers--
    Connections {
        target: MouseDpi
        enabled: root.on
        function onLine(text) {
            const was = root.dpi.count;
            root.dpi = T.dpi(root.dpi, text);
            if (root.dpi.count > was) dpiFlash.restart();
        }
    }
    Timer { id: dpiFlash; interval: 220 }
    readonly property var names: ({
        [Qt.LeftButton]: I18n.tr("Nút trái"), [Qt.MiddleButton]: I18n.tr("Nút giữa"), [Qt.RightButton]: I18n.tr("Nút phải"),
        [Qt.BackButton]: I18n.tr("Nút lùi"), [Qt.ForwardButton]: I18n.tr("Nút tiến")
    })
    function nameOf(b: var): string { return names[b] ?? I18n.tr("Nút %1").arg(Math.round(Math.log2(Number(b))) + 1); }
    readonly property string bounces: T.bounces(st, nameOf)
    readonly property var extra: Object.keys(st.count).filter(b => names[b] === undefined)
    function stop(): void { on = false; st = T.letGo(st); }
    onVisibleChanged: if (!visible) stop()

    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: root.on ? I18n.tr("Mọi nút và cuộn trong khung chỉ gửi cho phần thử; đưa con trỏ ra ngoài để dừng") : I18n.tr("Bấm vào khung bên dưới để bắt đầu")
    }
    Rectangle {
        id: pad
        Layout.fillWidth: true
        Layout.preferredHeight: 230
        radius: Theme.rounding.normal
        color: Qt.alpha(Theme.colors.m3onSurface, 0.06)
        border.width: root.on ? 2 : 1
        border.color: root.on ? Theme.colors.m3primary : Theme.colors.m3outlineVariant

        Item {
            id: mouse
            width: 130; height: 200
            anchors.centerIn: parent
            anchors.horizontalCenterOffset: -110
            Repeater {
                model: [{ b: Qt.LeftButton, x: 0, y: 0, w: 63, h: 84, tl: 60 }, { b: Qt.RightButton, x: 67, y: 0, w: 63, h: 84, tr: 60 },
                        { b: 0, x: 0, y: 88, w: 130, h: 112, bl: 60, br: 60 }, { b: Qt.MiddleButton, x: 54, y: 22, w: 22, h: 44, tl: 11, tr: 11, bl: 11, br: 11 },
                        { b: Qt.ForwardButton, x: -8, y: 92, w: 14, h: 30, tl: 5, tr: 5, bl: 5, br: 5 }, { b: Qt.BackButton, x: -8, y: 126, w: 14, h: 30, tl: 5, tr: 5, bl: 5, br: 5 }]
                Rectangle {
                    required property var modelData
                    readonly property bool down: root.st.held.includes(modelData.b)
                    x: modelData.x; y: modelData.y; width: modelData.w; height: modelData.h
                    topLeftRadius: modelData.tl ?? 4; topRightRadius: modelData.tr ?? 4
                    bottomLeftRadius: modelData.bl ?? 4; bottomRightRadius: modelData.br ?? 4
                    color: down ? Theme.colors.m3primary
                         : Qt.tint(Theme.colors.m3surfaceContainer, Qt.alpha(Theme.colors.m3primary, root.st.count[modelData.b] ? 0.3 : 0))
                    border.width: 2
                    border.color: root.st.bounce[modelData.b] ? Theme.colors.m3error : Theme.colors.m3onSurface
                }
            }
            Rectangle {
                x: 54; y: 96; width: 22; height: 14; radius: 5
                color: dpiFlash.running ? Theme.colors.m3primary : Qt.tint(Theme.colors.m3surfaceContainer, Qt.alpha(Theme.colors.m3primary, root.dpi.count ? 0.3 : 0))
                border.width: 2
                border.color: root.dpi.access === "ready" || !root.dpi.access ? Theme.colors.m3onSurface : Theme.colors.m3outlineVariant
            }
        }
        Column {
            anchors.left: mouse.right; anchors.leftMargin: 40
            anchors.verticalCenter: parent.verticalCenter
            spacing: 4
            Repeater {
                model: [Qt.LeftButton, Qt.MiddleButton, Qt.RightButton, Qt.BackButton, Qt.ForwardButton].concat(root.extra)
                StyledText {
                    required property var modelData
                    animateColor: false
                    text: root.nameOf(modelData) + ": " + (root.st.count[modelData] ?? 0)
                    color: root.st.held.includes(Number(modelData)) ? Theme.colors.m3primary : Theme.colors.m3onSurface
                }
            }
            StyledText { text: I18n.tr("Nhấp đúp: %1").arg(root.doubles) }
            StyledText { text: I18n.tr("Cuộn") + ": ↑ " + root.notches("up") + "  ↓ " + root.notches("down") + "  ← " + root.notches("left") + "  → " + root.notches("right") }
            StyledText {
                animateColor: false
                visible: root.dpi.access === "ready"
                text: I18n.tr("Nút tốc độ rê (DPI): %1").arg(root.dpi.count) + (root.dpi.now ? " · " + I18n.tr("đang ở %1").arg(root.dpi.now) : "")
                color: dpiFlash.running ? Theme.colors.m3primary : Theme.colors.m3onSurface
            }
            StyledText { visible: root.dpi.levels.length > 1; text: I18n.tr("Các mức đã thấy: %1").arg(root.dpi.levels.join(" · ")); size: "small"; color: Theme.colors.m3onSurfaceVariant }
        }
        MouseArea {
            anchors.fill: parent
            hoverEnabled: true
            preventStealing: true
            acceptedButtons: Qt.AllButtons
            onPressed: e => { root.on = true; root.st = T.step(root.st, e.button, true, Date.now()); }
            onReleased: e => root.st = T.step(root.st, e.button, false, Date.now())
            onDoubleClicked: { root.doubles++; root.doubleGap = root.st.gap; }
            onCanceled: root.st = T.letGo(root.st)
            onExited: if (!pressed) root.stop()
            onWheel: e => {
                e.accepted = root.on;
                if (root.on) root.wheel = T.wheel(root.wheel, e.angleDelta.x, e.angleDelta.y);
            }
        }
    }
    StyledText {
        visible: root.dpi.access === "none" || root.dpi.access === "denied"
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: root.dpi.access === "denied" ? I18n.tr("Chưa có quyền đọc nút tốc độ rê (DPI) của chuột Razer: cài OpenRGB ở Cài đặt → Đèn RGB rồi cắm lại chuột")
            : I18n.tr("Nút tốc độ rê (DPI) do chuột tự xử lý, không gửi cho máy; hiện chỉ đọc được trên chuột Razer")
    }
    TestTimes {
        Layout.fillWidth: true
        items: [
            { label: I18n.tr("Thời gian giữ"), ms: root.st.hold.last, note: root.st.hold.n > 1 ? I18n.tr("trung bình %1 · ngắn nhất %2 · dài nhất %3").arg(T.average(root.st.hold)).arg(root.st.hold.min).arg(root.st.hold.max) : "" },
            { label: I18n.tr("Cách lần bấm trước"), ms: root.st.gap, note: "" },
            { label: I18n.tr("Khoảng nhấp đúp"), ms: root.doubleGap, note: "" }
        ]
    }
    function notches(d: string): string { return String(Math.round(wheel[d] * 10) / 10); }
    RowLayout {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Chip { text: I18n.tr("Xoá kết quả"); icon: "restart_alt"; onClicked: { root.st = T.STATE0; root.wheel = T.WHEEL0; root.doubles = 0; root.doubleGap = null; root.dpi = Object.assign({}, T.DPI0, { access: root.dpi.access }); } }
        StyledText {
            visible: root.bounces !== ""
            Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
            text: I18n.tr("Có thể bị nhấn đúp (nhấn lại trong %1 ms): %2").arg(T.BOUNCE_MS).arg(root.bounces)
        }
    }
}
