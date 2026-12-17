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
    onPadChanged: st = G.TESTER0

    readonly property color on: Theme.colors.m3primary
    readonly property color off: Qt.alpha(Theme.colors.m3onSurface, 0.12)
    function held(c: string): bool { return st.held[c] === true; }
    function ax(a: string): real { return st.axes[a] ?? 0; }

    Process {
        running: root.visible && root.pad !== null
        command: Proc.guarded(["sh", "-c", 'exec stdbuf -oL od -An -v -tu1 -w8 "$1"', "sh", "/dev/input/" + (root.pad ? root.pad.js : "")])
        stdout: SplitParser { onRead: line => root.st = G.testerStep(root.st, G.parseEvent(line), root.map) }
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

    // the pad, drawn
    Item {
        visible: root.pad !== null
        Layout.preferredWidth: 440
        Layout.preferredHeight: 250

        // shoulders: the bumper, and the trigger filling as it is pressed
        Repeater {
            model: [{ b: "lb", t: "lt", x: 20, l: "LB" }, { b: "rb", t: "rt", x: 300, l: "RB" }]
            Item {
                required property var modelData
                x: modelData.x; y: 0; width: 120; height: 46
                StyledRect {
                    y: 24; width: parent.width; height: 22; radius: 11
                    color: root.held(parent.modelData.b) ? root.on : root.off
                    StyledText { anchors.centerIn: parent; text: parent.parent.modelData.l; size: "small"; color: root.held(parent.parent.modelData.b) ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface }
                }
                StyledRect {
                    width: parent.width; height: 18; radius: 9; color: root.off
                    StyledRect {
                        width: parent.width * root.ax(parent.parent.modelData.t); height: parent.height; radius: 9; color: root.on
                    }
                    StyledText { anchors.centerIn: parent; size: "small"; color: root.ax(parent.parent.modelData.t) >= 0.5 ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface; text: (parent.parent.modelData.t === "lt" ? "LT " : "RT ") + Math.round(root.ax(parent.parent.modelData.t) * 100) + "%" }
                }
            }
        }

        // sticks: the dot where the stick is, the ring lit when it is pressed in
        Repeater {
            model: [{ x: 70, y: 110, h: "lx", v: "ly", p: "l3" }, { x: 290, y: 180, h: "rx", v: "ry", p: "r3" }]
            Rectangle {
                required property var modelData
                x: modelData.x - 36; y: modelData.y - 36; width: 72; height: 72; radius: 36
                color: "transparent"
                border.width: root.held(modelData.p) ? 4 : 2
                border.color: root.held(modelData.p) ? root.on : Qt.alpha(Theme.colors.m3onSurface, 0.3)
                Rectangle {
                    width: 18; height: 18; radius: 9; color: root.on
                    x: parent.width / 2 - 9 + root.ax(parent.modelData.h) * 27
                    y: parent.height / 2 - 9 + root.ax(parent.modelData.v) * 27
                }
            }
        }

        // d-pad
        Repeater {
            model: [{ k: "up", x: 140, y: 160 }, { k: "down", x: 140, y: 208 }, { k: "left", x: 116, y: 184 }, { k: "right", x: 164, y: 184 }]
            StyledRect {
                required property var modelData
                x: modelData.x - 12; y: modelData.y - 12; width: 24; height: 24; radius: 5
                color: root.dp[modelData.k] ? root.on : root.off
            }
        }

        // select · mode · start
        Repeater {
            model: [{ c: "select", x: 180, i: "view_agenda" }, { c: "mode", x: 220, i: "radio_button_checked" }, { c: "start", x: 260, i: "menu" }]
            StyledRect {
                required property var modelData
                x: modelData.x - 15; y: 95; width: 30; height: 30; radius: 15
                color: root.held(modelData.c) ? root.on : root.off
                MaterialIcon { anchors.centerIn: parent; icon: parent.modelData.i; font.pixelSize: 16; color: root.held(parent.modelData.c) ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface }
            }
        }

        // face buttons
        Repeater {
            model: [{ c: "north", x: 370, y: 78 }, { c: "west", x: 340, y: 108 }, { c: "east", x: 400, y: 108 }, { c: "south", x: 370, y: 138 }]
            StyledRect {
                required property var modelData
                x: modelData.x - 15; y: modelData.y - 15; width: 30; height: 30; radius: 15
                color: root.held(modelData.c) ? root.on : root.off
                StyledText { anchors.centerIn: parent; text: root.face[parent.modelData.c]; font.weight: Font.Bold; color: root.held(parent.modelData.c) ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface }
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
}
