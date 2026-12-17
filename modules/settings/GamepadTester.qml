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

    // the pad, drawn as light line art (430 × 340 units): triggers filling as pressed, bumpers, sticks (the cap
    // follows the stick), d-pad petals, lettered face buttons, view / menu; what is held filled with the accent
    Canvas {
        id: padArt
        visible: root.pad !== null
        Layout.preferredWidth: 430
        Layout.preferredHeight: 340
        readonly property var stRef: root.st
        readonly property color ink: Theme.colors.m3onSurface
        readonly property color bodyFill: Theme.colors.m3surfaceContainerLow
        readonly property color edge: Theme.colors.m3outlineVariant   // (the body's outline, rings, shadow: neutral, as the reference)
        readonly property color tint: Theme.colors.m3primary
        readonly property color accentText: Theme.colors.m3onPrimary
        onStRefChanged: requestPaint()
        onInkChanged: requestPaint()
        onTintChanged: requestPaint()
        onEdgeChanged: requestPaint()
        onBodyFillChanged: requestPaint()
        readonly property string bodyPath: "M95 128 C150 120 280 120 335 128 C360 132 372 150 378 175 C386 215 392 270 390 320 C389 348 372 360 352 352 C335 345 315 312 300 296 C285 288 270 286 215 286 C160 286 145 288 130 296 C115 312 95 345 78 352 C58 360 41 348 40 320 C38 270 44 215 52 175 C58 150 70 132 95 128 Z"
        function rrect(g: var, x: real, y: real, w: real, h: real, r: real): void {
            g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
            g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
        }
        function ink2(g: var, on: bool): void {
            if (on) { g.fillStyle = String(tint); g.fill(); }
            g.strokeStyle = String(on ? tint : ink); g.lineWidth = 2; g.stroke();
        }
        // a d-pad arm: a small rounded wedge pointing at the middle
        function petal(g: var, cx: real, cy: real, deg: real): void {
            const t = deg * Math.PI / 180, P = (d, a) => [cx + d * Math.cos(t + a * Math.PI / 180), cy + d * Math.sin(t + a * Math.PI / 180)];
            const i = P(7, 0), l = P(18, -28), r = P(18, 28), m = P(21.5, 0);
            g.beginPath(); g.moveTo(i[0], i[1]); g.lineTo(l[0], l[1]); g.quadraticCurveTo(m[0], m[1], r[0], r[1]); g.closePath();
        }
        onPaint: {
            const g = getContext("2d");
            g.reset();
            g.scale(width / 430, height / 340);
            g.translate(0, -48);
            g.lineCap = "round"; g.lineJoin = "round";
            // triggers (filled from the bottom as pressed), bumpers
            for (const t of [{ x: 121, a: "lt", b: "lb" }, { x: 281, a: "rt", b: "rb" }]) {
                const v = root.ax(t.a);
                if (v > 0.01) { g.save(); rrect(g, t.x, 58, 28, 36, 14); g.clip(); g.fillStyle = String(tint); g.fillRect(t.x, 94 - 36 * v, 28, 36 * v); g.restore(); }
                rrect(g, t.x, 58, 28, 36, 14); g.strokeStyle = String(v > 0.01 ? tint : ink); g.lineWidth = 2; g.stroke();
                rrect(g, t.x - 4, 104, 36, 11, 5.5); ink2(g, root.held(t.b));
            }
            // the body: its shadow, the fill, a light outline, two faint lines down the grips
            g.save(); g.translate(0, 14); g.path = bodyPath; g.fillStyle = String(Qt.alpha(edge, 0.45)); g.fill(); g.restore();
            g.path = bodyPath; g.fillStyle = String(bodyFill); g.fill();
            g.strokeStyle = String(edge); g.lineWidth = 2; g.stroke();
            g.beginPath(); g.moveTo(58, 222); g.lineTo(128, 292); g.moveTo(372, 222); g.lineTo(302, 292);
            g.strokeStyle = String(Qt.alpha(edge, 0.35)); g.lineWidth = 1.5; g.stroke();
            // the rings round the sticks, the face buttons and the d-pad
            g.strokeStyle = String(Qt.alpha(edge, 0.8)); g.lineWidth = 3;
            for (const c of [[120, 183], [290, 183], [162, 243], [252, 243]]) { g.beginPath(); g.arc(c[0], c[1], 27, 0, 2 * Math.PI); g.stroke(); }
            // sticks: the cap moves with the stick; pressed in → filled
            for (const k of [{ x: 120, y: 183, h: "lx", v: "ly", p: "l3" }, { x: 252, y: 243, h: "rx", v: "ry", p: "r3" }]) {
                g.beginPath(); g.arc(k.x + root.ax(k.h) * 7, k.y + root.ax(k.v) * 7, 20, 0, 2 * Math.PI); ink2(g, root.held(k.p));
            }
            // view, menu
            g.beginPath(); g.arc(178, 185, 7, 0, 2 * Math.PI); ink2(g, root.held("select"));
            g.beginPath(); g.arc(236, 185, 7, 0, 2 * Math.PI); ink2(g, root.held("start"));
            // d-pad
            for (const d of [{ k: "up", a: -90 }, { k: "right", a: 0 }, { k: "down", a: 90 }, { k: "left", a: 180 }]) { petal(g, 162, 243, d.a); ink2(g, root.dp[d.k]); }
            // face buttons with their letters
            g.font = "bold 10px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
            for (const f of [{ c: "north", x: 290, y: 169 }, { c: "west", x: 276, y: 183 }, { c: "east", x: 304, y: 183 }, { c: "south", x: 290, y: 197 }]) {
                const on = root.held(f.c);
                g.beginPath(); g.arc(f.x, f.y, 7.5, 0, 2 * Math.PI); ink2(g, on);
                g.fillStyle = String(on ? accentText : ink); g.fillText(root.face[f.c] ?? "", f.x, f.y + 0.5);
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
