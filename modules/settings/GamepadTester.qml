import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../lib/gamepad.js" as G
import "../../lib/proc.js" as Proc

// 6.144.2: the gamepad tester (docs/6.144.2-gamepad-tester.md) — the pad's buttons, sticks, triggers
// and d-pad drawn as they are now, read from /dev/input/jsN only while this is shown. The js numbers
// are mapped to the kernel's standard gamepad codes (lib/gamepad.js jsMap), so a pad reads the same
// whatever its driver.
ColumnLayout {
    id: root
    spacing: Theme.spacing.small

    property int pick: 0
    readonly property var pad: Gamepads.pads[Math.min(pick, Gamepads.pads.length - 1)] ?? null
    readonly property var map: pad ? G.jsMap(G.bits(pad.key), G.bits(pad.abs), pad.vendor) : ({ buttons: [], axes: [] })
    readonly property var face: G.faceLabels(pad ? pad.vendor : "")
    property var st: G.TESTER0
    readonly property var dp: G.dpad(st)
    onPadChanged: { st = G.TESTER0; raw = G.RAW0; circL = null; circR = null; }
    // the details (every js button / axis by number) and the circularity test
    property var raw: G.RAW0
    property bool circ: false
    property var circL: null
    property var circR: null
    function circReset(): void { circL = null; circR = null; }

    readonly property color on: Theme.colors.m3primary
    readonly property color off: Qt.alpha(Theme.colors.m3onSurface, 0.12)
    function held(c: string): bool { return st.held[c] === true; }
    function ax(a: string): real { return st.axes[a] ?? 0; }

    Process {
        running: root.visible && root.pad !== null
        command: Proc.guarded(["sh", "-c", 'exec stdbuf -oL od -An -v -tu1 -w8 "$1"', "sh", "/dev/input/" + (root.pad ? root.pad.js : "")])
        stdout: SplitParser {
            onRead: line => {
                const ev = G.parseEvent(line);
                root.st = G.testerStep(root.st, ev, root.map);
                root.raw = G.rawStep(root.raw, ev);
                if (root.circ && ev && ev.kind === "axis") {
                    root.circL = G.circleStep(root.circL, root.ax("lx"), root.ax("ly"));
                    root.circR = G.circleStep(root.circR, root.ax("rx"), root.ax("ry"));
                }
            }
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

    // the pad, drawn as line art on one canvas: triggers filling as pressed, bumpers, sticks (the cap
    // following the stick), d-pad, face buttons, middle buttons; what is held filled with the accent
    Canvas {
        id: padArt
        visible: root.pad !== null
        Layout.preferredWidth: 446
        Layout.preferredHeight: 340
        readonly property var stRef: root.st
        readonly property color line: Qt.alpha(Theme.colors.m3onSurface, 0.55)
        readonly property color faint: Qt.alpha(Theme.colors.m3onSurface, 0.06)
        readonly property color accent: Theme.colors.m3primary
        readonly property color accentText: Theme.colors.m3onPrimary
        onStRefChanged: requestPaint()
        onLineChanged: requestPaint()
        onAccentChanged: requestPaint()
        function body(g: var, dy: real): void {
            const C = (a, b2, c) => g.bezierCurveTo(a[0], a[1] + dy, b2[0], b2[1] + dy, c[0], c[1] + dy);
            g.beginPath();
            g.moveTo(223, 68 + dy);
            C([290, 68], [338, 66], [372, 76]); C([414, 88], [436, 120], [440, 166]); C([446, 226], [440, 282], [418, 310]);
            C([402, 330], [366, 328], [354, 304]); C([338, 272], [312, 252], [274, 250]); C([248, 249], [198, 249], [172, 250]);
            C([134, 252], [108, 272], [92, 304]); C([80, 328], [44, 330], [28, 310]); C([6, 282], [0, 226], [6, 166]);
            C([10, 120], [32, 88], [74, 76]); C([108, 66], [156, 68], [223, 68]);
            g.closePath();
        }
        function rrect(g: var, x: real, y: real, w: real, h: real, r: real): void {
            g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
            g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
        }
        function circle(g: var, x: real, y: real, r: real): void { g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); }
        // a shape: stroked, filled with the accent when held
        function mark(g: var, on: bool): void {
            g.fillStyle = String(on ? accent : faint); g.fill();
            g.strokeStyle = String(on ? accent : line); g.lineWidth = 2; g.stroke();
        }
        onPaint: {
            const g = getContext("2d");
            g.reset();
            g.lineJoin = "round"; g.lineCap = "round";
            // triggers: the part pressed filled from the bottom
            for (const t of [{ x: 104, a: "lt" }, { x: 306, a: "rt" }]) {
                const v = root.ax(t.a);
                rrect(g, t.x, 14, 36, 50, 18); g.fillStyle = String(faint); g.fill();
                if (v > 0.01) {
                    g.save(); rrect(g, t.x, 14, 36, 50, 18); g.clip();
                    g.fillStyle = String(accent); g.fillRect(t.x, 64 - 50 * v, 36, 50 * v); g.restore();
                }
                rrect(g, t.x, 14, 36, 50, 18); g.strokeStyle = String(line); g.lineWidth = 2; g.stroke();
            }
            // bumpers
            rrect(g, 86, 60, 72, 16, 8); mark(g, root.held("lb"));
            rrect(g, 288, 60, 72, 16, 8); mark(g, root.held("rb"));
            // the body, and an inner line along it
            body(g, 0);
            g.fillStyle = String(faint); g.fill();
            g.strokeStyle = String(line); g.lineWidth = 2; g.stroke();
            g.save(); g.translate(223, 200); g.scale(0.94, 0.92); g.translate(-223, -200);
            body(g, 0); g.strokeStyle = String(Qt.alpha(Theme.colors.m3onSurface, 0.14)); g.lineWidth = 1.5; g.stroke(); g.restore();
            // sticks: the ring, the cap moved with the stick
            for (const k of [{ x: 92, y: 138, h: "lx", v: "ly", p: "l3" }, { x: 290, y: 206, h: "rx", v: "ry", p: "r3" }]) {
                circle(g, k.x, k.y, 34); g.fillStyle = String(faint); g.fill(); g.strokeStyle = String(line); g.lineWidth = 2; g.stroke();
                circle(g, k.x + root.ax(k.h) * 12, k.y + root.ax(k.v) * 12, 22); mark(g, root.held(k.p));
                circle(g, k.x + root.ax(k.h) * 12, k.y + root.ax(k.v) * 12, 15);
                g.strokeStyle = String(root.held(k.p) ? accentText : Qt.alpha(Theme.colors.m3onSurface, 0.25)); g.lineWidth = 1.5; g.stroke();
            }
            // d-pad: one cross; the arm held filled
            const dx = 156, dy = 206, w = 22, l = 26, h = w / 2;
            const cross = () => {
                g.beginPath();
                g.moveTo(dx - h, dy - h - l + 4); g.arcTo(dx - h, dy - h - l, dx + h, dy - h - l, 4); g.arcTo(dx + h, dy - h - l, dx + h, dy - h, 4);
                g.lineTo(dx + h, dy - h); g.lineTo(dx + h + l - 4, dy - h); g.arcTo(dx + h + l, dy - h, dx + h + l, dy + h, 4); g.arcTo(dx + h + l, dy + h, dx + h, dy + h, 4);
                g.lineTo(dx + h, dy + h); g.lineTo(dx + h, dy + h + l - 4); g.arcTo(dx + h, dy + h + l, dx - h, dy + h + l, 4); g.arcTo(dx - h, dy + h + l, dx - h, dy + h, 4);
                g.lineTo(dx - h, dy + h); g.lineTo(dx - h - l + 4, dy + h); g.arcTo(dx - h - l, dy + h, dx - h - l, dy - h, 4); g.arcTo(dx - h - l, dy - h, dx - h, dy - h, 4);
                g.lineTo(dx - h, dy - h); g.closePath();
            };
            cross(); g.fillStyle = String(faint); g.fill();
            g.save(); cross(); g.clip(); g.fillStyle = String(accent);
            if (root.dp.up) g.fillRect(dx - h, dy - h - l, w, l);
            if (root.dp.down) g.fillRect(dx - h, dy + h, w, l);
            if (root.dp.left) g.fillRect(dx - h - l, dy - h, l, w);
            if (root.dp.right) g.fillRect(dx + h, dy - h, l, w);
            g.restore();
            cross(); g.strokeStyle = String(line); g.lineWidth = 2; g.stroke();
            circle(g, dx, dy, 5); g.strokeStyle = String(Qt.alpha(Theme.colors.m3onSurface, 0.25)); g.lineWidth = 1.5; g.stroke();
            // middle: view · guide · menu
            circle(g, 192, 138, 9); mark(g, root.held("select"));
            circle(g, 223, 112, 15); mark(g, root.held("mode"));
            circle(g, 254, 138, 9); mark(g, root.held("start"));
            // face buttons with their letters
            g.font = "bold 14px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
            for (const f of [{ c: "north", x: 356, y: 108 }, { c: "west", x: 328, y: 136 }, { c: "east", x: 384, y: 136 }, { c: "south", x: 356, y: 164 }]) {
                const on = root.held(f.c);
                circle(g, f.x, f.y, 15); mark(g, on);
                g.fillStyle = String(on ? accentText : Theme.colors.m3onSurface); g.fillText(root.face[f.c] ?? "", f.x, f.y + 1);
            }
        }
    }
    // 6.144.3: a short rumble (scripts/pad-rumble.py: evdev force feedback)
    Row {
        visible: root.pad !== null && root.pad.rumble && root.pad.event !== ""
        spacing: Theme.spacing.small
        Repeater {
            model: [{ l: I18n.tr("Rung nhẹ"), s: 0, w: 40000 }, { l: I18n.tr("Rung mạnh"), s: 60000, w: 20000 }]
            Chip {
                required property var modelData
                text: modelData.l; icon: "vibration"
                onClicked: Quickshell.execDetached(["python3", "-I", Quickshell.shellDir + "/scripts/pad-rumble.py",
                                                    "/dev/input/" + root.pad.event, "600", String(modelData.s), String(modelData.w)])
            }
        }
    }
    StyledText {
        visible: root.pad !== null
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Cần trái %1, %2 · cần phải %3, %4").arg(root.ax("lx").toFixed(2)).arg(root.ax("ly").toFixed(2)).arg(root.ax("rx").toFixed(2)).arg(root.ax("ry").toFixed(2))
              + (root.st.extra.length ? " · " + I18n.tr("Nút khác: %1").arg(root.st.extra.join(", ")) : "")
    }

    // ── details: the device, every js button / axis raw, circularity ──
    SectionTitle { text: "Thông số"; visible: root.pad !== null }
    Flow {
        visible: root.pad !== null
        Layout.fillWidth: true
        spacing: Theme.spacing.large
        Repeater {
            model: root.pad ? [
                { k: I18n.tr("Mã thiết bị"), v: root.pad.vendor + "-" + root.pad.product },
                { k: I18n.tr("Thiết bị"), v: "/dev/input/" + root.pad.js + (root.pad.event ? " · " + root.pad.event : "") },
                { k: I18n.tr("Nút · trục"), v: root.map.buttons.length + " · " + root.map.axes.length },
                { k: I18n.tr("Thời điểm"), v: (root.raw.time / 1000).toFixed(3) + " s" },
                { k: I18n.tr("Rung"), v: root.pad.rumble ? I18n.tr("Có") : I18n.tr("Không") },
                { k: I18n.tr("Pin"), v: root.pad.battery ? Math.round(root.pad.battery.level * 100) + "%" + (root.pad.battery.charging ? " · " + I18n.tr("đang sạc") : "") : "—" }
            ] : []
            Column {
                required property var modelData
                StyledText { text: modelData.k; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                StyledText { text: modelData.v; font.family: Theme.monoFamily ?? Theme.fontFamily }
            }
        }
    }
    Flow {
        visible: root.pad !== null
        Layout.fillWidth: true
        spacing: 6
        Repeater {
            model: root.map.buttons.length
            StyledRect {
                id: bcell
                required property int index
                readonly property bool down: root.raw.buttons[index] === 1
                readonly property string nm: G.buttonName(root.map, index)
                width: 64; height: 44; radius: 8
                color: down ? root.on : root.off
                Column {
                    anchors.left: parent.left; anchors.leftMargin: 8; anchors.verticalCenter: parent.verticalCenter
                    StyledText {
                        text: "B" + bcell.index + (bcell.nm ? " " + (root.face[bcell.nm] ?? bcell.nm.toUpperCase()) : "")
                        size: "small"; color: bcell.down ? Theme.colors.m3onPrimary : Theme.colors.m3onSurfaceVariant
                    }
                    StyledText {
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
            StyledRect {
                id: acell
                required property int index
                readonly property real v: root.raw.axes[index] ?? 0
                width: 120; height: 44; radius: 8
                color: root.off
                StyledRect {   // (how far, from the middle)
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
                        // each 10° the farthest the stick reached, as a filled wedge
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
                        // where the stick is now
                        g.strokeStyle = String(Theme.colors.m3onPrimaryContainer); g.lineWidth = 2;
                        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + px * r, cy + py * r); g.stroke();
                        g.fillStyle = String(Theme.colors.m3onPrimaryContainer);
                        g.beginPath(); g.arc(cx + px * r, cy + py * r, 4, 0, 2 * Math.PI); g.fill();
                    }
                    Column {   // the average error, in the middle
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
