import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/gamepad.js" as G
import "../../lib/proc.js" as Proc

ColumnLayout {
    id: root
    spacing: Theme.spacing.small

    property int pick: 0
    readonly property var pad: Gamepads.pads[Math.min(pick, Gamepads.pads.length - 1)] ?? null
    readonly property var map: pad ? G.jsMap(G.bits(pad.key), G.bits(pad.abs), pad.vendor) : ({ buttons: [], axes: [] })
    readonly property var face: G.faceLabels(pad ? pad.vendor : "")
    property var st: G.TESTER0
    readonly property var dp: G.dpad(st)
    readonly property string js: pad ? pad.js : ""
    readonly property string event: pad ? pad.event : ""
    readonly property string padId: js + " " + event
    onPadIdChanged: { st = G.TESTER0; raw = G.RAW0; circL = null; circR = null; pending.st = G.TESTER0; pending.raw = G.RAW0; pending.circL = null; pending.circR = null; pending.dirty = false; }
    property var raw: G.RAW0
    property bool circ: false
    property var circL: null
    property var circR: null
    function circReset(): void { circL = null; circR = null; pending.circL = null; pending.circR = null; }

    readonly property color on: Theme.colors.m3primary
    readonly property color off: Qt.alpha(Theme.colors.m3onSurface, 0.12)
    function held(c: string): bool { return st.held[c] === true; }
    function ax(a: string): real { return st.axes[a] ?? 0; }

    QtObject {
        id: pending
        property var st: G.TESTER0
        property var raw: G.RAW0
        property var circL: null
        property var circR: null
        property bool dirty: false
    }
    FrameAnimation {
        running: root.visible && root.pad !== null && pending.dirty
        onTriggered: {
            root.st = pending.st;
            root.raw = pending.raw;
            if (root.circ) { root.circL = pending.circL; root.circR = pending.circR; }
            pending.dirty = false;
        }
    }

    readonly property bool aloneWanted: Config.get("gamepad.testAlone", true)
    readonly property bool aloneAble: visible && aloneWanted && event !== "" && !Gamepads.recording && !Couch.open && !Couch.gameFocused
    readonly property string readKey: (aloneAble ? "alone " : "shared ") + padId
    property string aloneState: ""
    onReadKeyChanged: aloneState = ""
    readonly property bool alone: aloneAble && aloneState !== "busy" && aloneState !== "failed"
    readonly property bool aloneOn: alone && aloneState === "grabbed"
    Binding { target: Gamepads; property: "testing"; value: root.aloneOn; restoreMode: Binding.RestoreBindingOrValue }

    Instantiator {
        id: aloneReader
        model: root.alone ? [root.event] : []
        delegate: Process {
            required property string modelData
            running: true
            command: Proc.guarded(["python3", "-I", Quickshell.shellDir + "/scripts/pad-read.py", "/dev/input/" + modelData])
            stdinEnabled: true
            stdout: SplitParser { onRead: line => { if (line === "grabbed" || line === "busy") root.aloneState = line; else root.take(line); } }
            onExited: if (root.alone && root.event === modelData) root.aloneState = "failed"
        }
    }
    function rumble(strong: int, weak: int): void {
        const reader = aloneReader.objectAt(0);
        if (reader) reader.write("rumble 600 " + strong + " " + weak + "\n");
        else Quickshell.execDetached(["python3", "-I", Quickshell.shellDir + "/scripts/pad-rumble.py",
                                      "/dev/input/" + event, "600", String(strong), String(weak)]);
    }
    function take(line: string): void {
        const ev = G.parseEvent(line);
        if (!ev) return;
        pending.st = G.testerStep(pending.st, ev, map);
        pending.raw = G.rawStep(pending.raw, ev);
        if (circ && ev.kind === "axis") {
            const a = pending.st.axes;
            pending.circL = G.circleStep(pending.circL, a.lx ?? 0, a.ly ?? 0);
            pending.circR = G.circleStep(pending.circR, a.rx ?? 0, a.ry ?? 0);
        }
        pending.dirty = true;
    }
    Instantiator {
        model: root.visible && root.js !== "" && !root.alone ? [root.js] : []
        delegate: Process {
            required property string modelData
            running: true
            command: Proc.guarded(["sh", "-c", 'exec stdbuf -oL od -An -v -tu1 -w8 "$1"', "sh", "/dev/input/" + modelData])
            stdout: SplitParser { onRead: line => root.take(line) }
        }
    }

    Flow {
        visible: Gamepads.pads.length > 1
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: Gamepads.pads
            Chip {
                required property var modelData
                required property int index
                text: modelData.name; maxWidth: 260
                selected: root.pick === index
                onClicked: root.pick = index
            }
        }
    }
    StyledText {
        visible: !root.pad
        text: I18n.tr("Cắm tay cầm để thử")
        color: Theme.colors.m3onSurfaceVariant
    }

    RowLayout {
        visible: root.event !== ""
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Chip {
            text: I18n.tr("Chỉ gửi cho phần thử"); icon: root.aloneOn ? "lock" : "lock_open"
            selected: root.aloneWanted
            onClicked: Config.set("gamepad.testAlone", !root.aloneWanted)
        }
        StyledText {
            Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
            text: root.aloneOn ? I18n.tr("Steam, game và shell không nhận nút bấm cho tới khi tắt nút này hoặc rời trang")
                    + (G.readDirect(root.pad.vendor) ? " · " + I18n.tr("Steam đọc thẳng loại tay cầm này: nếu vẫn lọt lệnh, hãy thoát Steam") : "")
                : !root.aloneWanted ? I18n.tr("Nút bấm vẫn điều khiển Steam, game và shell")
                : root.aloneState === "busy" ? I18n.tr("Chương trình khác đang giữ riêng tay cầm")
                : root.aloneState === "failed" ? I18n.tr("Không giữ riêng được tay cầm: nút bấm vẫn điều khiển Steam, game và shell")
                : Gamepads.recording ? I18n.tr("Tạm nhả tay cầm để ghi tổ hợp nút")
                : !root.alone ? I18n.tr("Tạm nhả tay cầm cho game hoặc chế độ sofa")
                : I18n.tr("Thả hết nút và cần để bắt đầu")
        }
    }
    property string drawStyle: ""
    readonly property bool ps: drawStyle ? drawStyle === "ps" : (pad?.vendor === "054c")
    Row {
        visible: root.pad !== null
        spacing: Theme.spacing.small
        Chip { text: "Xbox"; icon: "sports_esports"; selected: !root.ps; onClicked: root.drawStyle = "xbox" }
        Chip { text: "PlayStation"; icon: "sports_esports"; selected: root.ps; onClicked: root.drawStyle = "ps" }
    }
    Canvas {
        id: padArt
        visible: root.pad !== null
        Layout.preferredWidth: 450
        Layout.preferredHeight: 330
        readonly property var stRef: root.st
        readonly property bool psRef: root.ps
        onPsRefChanged: requestPaint()
        readonly property color ink: Theme.colors.m3onSurface
        readonly property color tint: Theme.colors.m3primary
        readonly property color accentText: Theme.colors.m3onPrimary
        onStRefChanged: requestPaint()
        onInkChanged: requestPaint()
        onTintChanged: requestPaint()
        readonly property string bodyPath: "M205 32 C160 32, 120 26, 100 24 C85 22, 75 26, 66 36 C40 62, 22 110, 12 170 C4 220, 8 265, 30 282 C48 295, 70 285, 84 265 C98 245, 112 222, 130 212 C160 198, 180 196, 205 196 C230 196, 250 198, 280 212 C298 222, 312 245, 326 265 C340 285, 362 295, 380 282 C402 265, 406 220, 398 170 C388 110, 370 62, 344 36 C335 26, 325 22, 310 24 C290 26, 250 32, 205 32 Z"
        readonly property var bumper: ({ lb: "M60 42 C66 22 90 10 118 13 C132 15 140 22 134 29 C110 25 88 28 66 46 Z",
                                         rb: "M350 42 C344 22 320 10 292 13 C278 15 270 22 276 29 C300 25 322 28 344 46 Z" })
        readonly property var trigger: ({ lt: "M84 18 C86 6 98 0 112 2 C120 3 124 8 122 13 C110 13 96 15 84 18 Z",
                                          rt: "M326 18 C324 6 312 0 298 2 C290 3 286 8 288 13 C300 13 314 15 326 18 Z" })
        readonly property string cross: "M145 126 h14 v14 h14 v14 h-14 v14 h-14 v-14 h-14 v-14 h14 z"
        function clear(g: var): void {
            g.save(); g.globalCompositeOperation = "destination-out"; g.fillStyle = "#000000"; g.fill(); g.restore();
        }
        function line(g: var, on: bool, alpha: real): void {
            if (on) { g.fillStyle = String(tint); g.fill(); }
            g.strokeStyle = String(on ? tint : Qt.alpha(ink, alpha)); g.lineWidth = 2; g.stroke();
        }
        function circle(g: var, x: real, y: real, r: real): void { g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); }
        function drawPs(g: var): void {
            g.beginPath(); g.moveTo(152, 30); g.lineTo(258, 30); g.arcTo(270, 30, 270, 42, 12); g.lineTo(268, 88); g.arcTo(268, 100, 256, 100, 12);
            g.lineTo(154, 100); g.arcTo(142, 100, 142, 88, 12); g.lineTo(140, 42); g.arcTo(140, 30, 152, 30, 12); g.closePath(); line(g, false, 1);
            for (const b of [{ x: 124, c: "select" }, { x: 286, c: "start" }]) {
                g.beginPath(); g.moveTo(b.x - 3.5, 38); g.arcTo(b.x + 3.5, 38, b.x + 3.5, 56, 3.5); g.arcTo(b.x + 3.5, 56, b.x - 3.5, 56, 3.5);
                g.arcTo(b.x - 3.5, 56, b.x - 3.5, 38, 3.5); g.arcTo(b.x - 3.5, 38, b.x + 3.5, 38, 3.5); g.closePath(); line(g, root.held(b.c), 1);
            }
            const dx = 86, dy = 84;
            for (const d of [{ k: "up", a: -90 }, { k: "right", a: 0 }, { k: "down", a: 90 }, { k: "left", a: 180 }]) {
                g.save(); g.translate(dx, dy); g.rotate(d.a * Math.PI / 180);
                g.beginPath(); g.moveTo(8, 0); g.lineTo(14, -9); g.lineTo(30, -9); g.arcTo(34, -9, 34, -5, 4); g.lineTo(34, 5); g.arcTo(34, 9, 30, 9, 4); g.lineTo(14, 9); g.closePath();
                line(g, root.dp[d.k], 1); g.restore();
            }
            for (const k of [{ x: 150, y: 150, h: "lx", v: "ly", p: "l3" }, { x: 260, y: 150, h: "rx", v: "ry", p: "r3" }]) {
                circle(g, k.x, k.y, 31); line(g, false, 0.35);
                const cx = k.x + root.ax(k.h) * 8, cy = k.y + root.ax(k.v) * 8, on = root.held(k.p);
                circle(g, cx, cy, 23); clear(g); line(g, on, 1);
                circle(g, cx, cy, 14); g.strokeStyle = String(on ? accentText : Qt.alpha(ink, 0.5)); g.lineWidth = 2; g.stroke();
            }
            circle(g, 205, 140, 9); line(g, root.held("mode"), 1);
            g.beginPath(); g.moveTo(199, 160); g.lineTo(211, 160); g.arcTo(214, 160, 214, 163, 3); g.arcTo(214, 166, 211, 166, 3); g.lineTo(199, 166);
            g.arcTo(196, 166, 196, 163, 3); g.arcTo(196, 160, 199, 160, 3); g.closePath(); line(g, false, 1);
            for (const f of [{ c: "north", x: 324, y: 56 }, { c: "west", x: 297, y: 84 }, { c: "east", x: 351, y: 84 }, { c: "south", x: 324, y: 112 }]) {
                const on = root.held(f.c);
                circle(g, f.x, f.y, 13); line(g, on, 1);
                g.strokeStyle = String(on ? accentText : ink); g.lineWidth = 1.8; g.beginPath();
                if (f.c === "north") { g.moveTo(f.x, f.y - 6); g.lineTo(f.x + 6, f.y + 4.5); g.lineTo(f.x - 6, f.y + 4.5); g.closePath(); }
                else if (f.c === "east") g.arc(f.x, f.y, 5.5, 0, 2 * Math.PI);
                else if (f.c === "south") { g.moveTo(f.x - 5, f.y - 5); g.lineTo(f.x + 5, f.y + 5); g.moveTo(f.x + 5, f.y - 5); g.lineTo(f.x - 5, f.y + 5); }
                else { g.moveTo(f.x - 5, f.y - 5); g.lineTo(f.x + 5, f.y - 5); g.lineTo(f.x + 5, f.y + 5); g.lineTo(f.x - 5, f.y + 5); g.closePath(); }
                g.stroke();
            }
        }
        onPaint: {
            const g = getContext("2d");
            g.reset();
            g.scale(width / 450, height / 330);
            g.translate(20, 14);
            g.lineCap = "round"; g.lineJoin = "round";
            for (const t of ["lt", "rt"]) {
                const v = root.ax(t);
                g.path = trigger[t];
                if (v > 0.01) { g.fillStyle = String(Qt.alpha(tint, 0.25 + 0.75 * v)); g.fill(); }
                g.strokeStyle = String(v > 0.01 ? tint : ink); g.lineWidth = 2; g.stroke();
            }
            g.font = "bold 12px sans-serif"; g.textBaseline = "middle";
            for (const t of [{ a: "lt", x: 78, al: "right", l: "LT" }, { a: "rt", x: 332, al: "left", l: "RT" }]) {
                const v = root.ax(t.a);
                g.textAlign = t.al; g.fillStyle = String(v > 0.01 ? tint : ink);
                g.fillText(t.l + " " + Math.round(v * 100) + "%", t.x, 8);
            }
            g.path = bodyPath; clear(g); g.fillStyle = String(Qt.alpha(ink, 0.03)); g.fill();
            g.strokeStyle = String(ink); g.lineWidth = 2; g.stroke();
            g.beginPath(); g.moveTo(44, 92); g.bezierCurveTo(24, 150, 18, 230, 38, 270);
            g.moveTo(366, 92); g.bezierCurveTo(386, 150, 392, 230, 372, 270);
            g.strokeStyle = String(Qt.alpha(ink, 0.35)); g.stroke();
            for (const b of ["lb", "rb"]) { g.path = bumper[b]; clear(g); line(g, root.held(b), 1); }
            if (root.ps) { drawPs(g); return; }
            for (const k of [{ x: 100, y: 83, h: "lx", v: "ly", p: "l3" }, { x: 248, y: 140, h: "rx", v: "ry", p: "r3" }]) {
                circle(g, k.x, k.y, 34); line(g, false, 0.35);
                const cx = k.x + root.ax(k.h) * 9, cy = k.y + root.ax(k.v) * 9, on = root.held(k.p);
                circle(g, cx, cy, 25); clear(g); line(g, on, 1);
                circle(g, cx, cy, 15); g.strokeStyle = String(on ? accentText : Qt.alpha(ink, 0.5)); g.lineWidth = 2; g.stroke();
            }
            circle(g, 152, 147, 30); line(g, false, 1);
            g.save(); g.path = cross; g.clip(); g.fillStyle = String(tint);
            if (root.dp.up) g.fillRect(145, 126, 14, 14);
            if (root.dp.down) g.fillRect(145, 154, 14, 14);
            if (root.dp.left) g.fillRect(131, 140, 14, 14);
            if (root.dp.right) g.fillRect(159, 140, 14, 14);
            g.restore();
            g.path = cross; g.strokeStyle = String(ink); g.lineWidth = 2; g.stroke();
            circle(g, 205, 52, 15); line(g, root.held("mode"), 1);
            circle(g, 174, 84, 7); line(g, root.held("select"), 1);
            circle(g, 236, 84, 7); line(g, root.held("start"), 1);
            g.beginPath(); g.moveTo(201.5, 100); g.arcTo(213, 100, 213, 109, 4.5); g.arcTo(213, 109, 197, 109, 4.5);
            g.arcTo(197, 109, 197, 100, 4.5); g.arcTo(197, 100, 213, 100, 4.5); g.closePath(); line(g, false, 1);
            g.font = "bold 13px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
            for (const f of [{ c: "north", x: 303, y: 55 }, { c: "west", x: 276, y: 82 }, { c: "east", x: 330, y: 82 }, { c: "south", x: 303, y: 109 }]) {
                const on = root.held(f.c);
                circle(g, f.x, f.y, 12); line(g, on, 1);
                g.fillStyle = String(on ? accentText : ink); g.fillText(root.face[f.c] ?? "", f.x, f.y + 1);
            }
        }
    }
    Row {
        visible: root.pad !== null && root.pad.rumble && root.pad.event !== ""
        spacing: Theme.spacing.small
        Repeater {
            model: [{ l: I18n.tr("Rung nhẹ"), s: 0, w: 40000 }, { l: I18n.tr("Rung mạnh"), s: 60000, w: 20000 }]
            Chip {
                required property var modelData
                text: modelData.l; icon: "vibration"
                onClicked: root.rumble(modelData.s, modelData.w)
            }
        }
    }
    StyledText {
        visible: root.pad !== null
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Cần trái %1, %2 · cần phải %3, %4").arg(root.ax("lx").toFixed(2)).arg(root.ax("ly").toFixed(2)).arg(root.ax("rx").toFixed(2)).arg(root.ax("ry").toFixed(2))
              + (root.st.extra.length ? " · " + I18n.tr("Nút khác: %1").arg(root.st.extra.join(", ")) : "")
    }

    SectionTitle { text: "Thông số"; visible: root.pad !== null }
    Flow {
        visible: root.pad !== null
        Layout.fillWidth: true
        spacing: Theme.spacing.large
        Repeater {
            model: ["id", "dev", "cnt", "time", "rumble", "bat"]
            Column {
                required property string modelData
                StyledText {
                    text: modelData === "id" ? I18n.tr("Mã thiết bị")
                        : modelData === "dev" ? I18n.tr("Thiết bị")
                        : modelData === "cnt" ? I18n.tr("Nút · trục")
                        : modelData === "time" ? I18n.tr("Thời điểm")
                        : modelData === "rumble" ? I18n.tr("Rung")
                        : I18n.tr("Pin")
                    size: "small"; color: Theme.colors.m3onSurfaceVariant
                }
                StyledText {
                    text: !root.pad ? ""
                        : modelData === "id" ? root.pad.vendor + "-" + root.pad.product
                        : modelData === "dev" ? "/dev/input/" + root.pad.js + (root.pad.event ? " · " + root.pad.event : "")
                        : modelData === "cnt" ? root.map.buttons.length + " · " + root.map.axes.length
                        : modelData === "time" ? (root.raw.time / 1000).toFixed(3) + " s"
                        : modelData === "rumble" ? (root.pad.rumble ? I18n.tr("Có") : I18n.tr("Không"))
                        : (root.pad.battery ? Math.round(root.pad.battery.level * 100) + "%" + (root.pad.battery.charging ? " · " + I18n.tr("đang sạc") : "") : "—")
                    font.family: Theme.monoFamily ?? Theme.fontFamily
                }
            }
        }
    }
    Flow {
        visible: root.pad !== null
        Layout.fillWidth: true
        spacing: 6
        Repeater {
            model: root.map.buttons.length
            Rectangle {
                id: bcell
                required property int index
                readonly property bool down: root.raw.buttons[index] === 1
                readonly property string nm: G.buttonName(root.map, index)
                width: 64; height: 44; radius: 8
                color: down ? root.on : root.off
                Column {
                    anchors.left: parent.left; anchors.leftMargin: 8; anchors.verticalCenter: parent.verticalCenter
                    StyledText {
                        animateColor: false
                        text: "B" + bcell.index + (bcell.nm ? " " + (root.face[bcell.nm] ?? bcell.nm.toUpperCase()) : "")
                        size: "small"; color: bcell.down ? Theme.colors.m3onPrimary : Theme.colors.m3onSurfaceVariant
                    }
                    StyledText {
                        animateColor: false
                        text: (bcell.down ? 1 : 0).toFixed(2)
                        font.family: Theme.monoFamily ?? Theme.fontFamily
                        color: bcell.down ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface
                    }
                }
            }
        }
    }
    Flow {
        visible: root.pad !== null
        Layout.fillWidth: true
        spacing: 6
        Repeater {
            model: root.map.axes.length
            Rectangle {
                id: acell
                required property int index
                readonly property real v: root.raw.axes[index] ?? 0
                width: 120; height: 44; radius: 8
                color: root.off
                Rectangle {
                    height: 4; radius: 2; y: parent.height - 6
                    x: parent.width / 2 + Math.min(0, acell.v) * (parent.width / 2 - 8)
                    width: Math.abs(acell.v) * (parent.width / 2 - 8)
                    color: root.on
                }
                Column {
                    anchors.left: parent.left; anchors.leftMargin: 8; anchors.top: parent.top; anchors.topMargin: 4
                    StyledText { text: "A" + acell.index + " " + G.axisName(root.map, acell.index).toUpperCase(); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                    StyledText { text: acell.v.toFixed(5); font.family: Theme.monoFamily ?? Theme.fontFamily }
                }
            }
        }
    }
    RowLayout {
        visible: root.pad !== null
        spacing: Theme.spacing.small
        Chip {
            text: I18n.tr("Kiểm độ tròn"); icon: "radio_button_unchecked"
            selected: root.circ
            onClicked: { root.circ = !root.circ; root.circReset(); }
        }
        StyledText {
            visible: root.circ
            size: "small"; color: Theme.colors.m3onSurfaceVariant
            text: I18n.tr("Xoay mỗi cần sát mép vài vòng")
        }
    }
    Row {
        visible: root.pad !== null && root.circ
        spacing: Theme.spacing.large
        Repeater {
            model: [{ l: I18n.tr("Cần trái"), c: "circL", h: "lx", v: "ly" }, { l: I18n.tr("Cần phải"), c: "circR", h: "rx", v: "ry" }]
            Column {
                id: ccol
                required property var modelData
                readonly property var circData: root[modelData.c]
                readonly property var stats: G.circleStats(circData)
                spacing: 4
                Canvas {
                    id: cv
                    width: 160; height: 160
                    readonly property var dataRef: ccol.circData
                    readonly property real px: root.ax(ccol.modelData.h)
                    readonly property real py: root.ax(ccol.modelData.v)
                    onDataRefChanged: requestPaint()
                    onPxChanged: requestPaint()
                    onPyChanged: requestPaint()
                    onPaint: {
                        const g = getContext("2d"), r = 70, cx = 80, cy = 80;
                        const pri = Theme.colors.m3primary;
                        g.reset();
                        g.fillStyle = String(Qt.alpha(Theme.colors.m3onSurface, 0.06));
                        g.beginPath(); g.arc(cx, cy, r, 0, 2 * Math.PI); g.fill();
                        const m = ccol.circData ? ccol.circData.max : [];
                        g.fillStyle = String(Qt.alpha(pri, 0.55));
                        g.strokeStyle = String(Qt.alpha(pri, 0.85)); g.lineWidth = 0.5;
                        for (let i = 0; i < m.length; i++) {
                            if (!m[i]) continue;
                            const a0 = i / m.length * 2 * Math.PI, a1 = (i + 1) / m.length * 2 * Math.PI;
                            g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, Math.min(1.08, m[i]) * r, a0, a1); g.closePath(); g.fill(); g.stroke();
                        }
                        g.strokeStyle = String(Qt.alpha(Theme.colors.m3onSurface, 0.35)); g.lineWidth = 1;
                        g.beginPath(); g.arc(cx, cy, r, 0, 2 * Math.PI); g.stroke();
                        g.beginPath(); g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); g.stroke();
                        g.strokeStyle = String(Theme.colors.m3onPrimaryContainer); g.lineWidth = 2;
                        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + px * r, cy + py * r); g.stroke();
                        g.fillStyle = String(Theme.colors.m3onPrimaryContainer);
                        g.beginPath(); g.arc(cx + px * r, cy + py * r, 4, 0, 2 * Math.PI); g.fill();
                    }
                    Column {
                        visible: ccol.stats.error >= 0
                        anchors.centerIn: parent
                        StyledText { anchors.horizontalCenter: parent.horizontalCenter; text: I18n.tr("Sai lệch TB"); size: "small"; font.weight: Font.DemiBold; color: Theme.colors.m3onSurface }
                        StyledText { anchors.horizontalCenter: parent.horizontalCenter; text: ccol.stats.error.toFixed(1) + "%"; font.pixelSize: 22; font.weight: Font.Bold; color: Theme.colors.m3onSurface }
                    }
                }
                StyledText { text: ccol.modelData.l; size: "small"; font.weight: Font.DemiBold }
                StyledText {
                    size: "small"; color: Theme.colors.m3onSurfaceVariant
                    text: (ccol.stats.error < 0 ? I18n.tr("Chưa có số đo") : I18n.tr("Đã quét %1%").arg(Math.round(ccol.stats.coverage * 100)))
                        + "  ·  " + root.ax(ccol.modelData.h).toFixed(5) + ", " + root.ax(ccol.modelData.v).toFixed(5)
                }
            }
        }
    }
}
