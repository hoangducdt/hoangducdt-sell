import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// 6.119.2: gamepad combos → shell actions (services/Gamepads.qml). A combo is recorded on the pad
// itself (button numbers depend on the driver): "Thêm tổ hợp", hold 1–3 buttons, let go.
ColumnLayout {
    id: root
    spacing: Theme.spacing.small
    readonly property var acts: [
        { v: "desk", t: I18n.tr("Bàn công cụ"), i: "sports_esports" },
        { v: "hud", t: I18n.tr("Game HUD"), i: "monitoring" },
        { v: "screenshot", t: I18n.tr("Chụp màn hình"), i: "screenshot_monitor" },
        { v: "launcher", t: I18n.tr("Launcher"), i: "search" },
        { v: "mic", t: I18n.tr("Tắt / bật mic"), i: "mic_off" },
        { v: "record", t: I18n.tr("Quay màn hình"), i: "radio_button_checked" },
        { v: "couch", t: I18n.tr("Chế độ sofa"), i: "weekend" }   // 6.151
    ]
    function comboText(b: var): string { return b.map(n => I18n.tr("Nút %1").arg(n)).join(" + "); }
    function setAction(i: int, v: string): void {
        const l = Gamepads.bindings.map(x => ({ buttons: x.buttons, action: x.action }));
        l[i].action = v;
        Gamepads.setBindings(l);
    }
    Connections {
        target: Gamepads
        function onRecorded(buttons: var): void {
            Gamepads.setBindings(Gamepads.bindings.concat([{ buttons: buttons, action: "desk" }]));
        }
    }
    Component.onDestruction: Gamepads.stopRecording()

    Repeater {
        model: Gamepads.bindings
        ColumnLayout {
            id: bind
            required property var modelData
            required property int index
            Layout.fillWidth: true
            spacing: 4
            RowLayout {
                Layout.fillWidth: true
                MaterialIcon { icon: "gamepad"; color: Theme.colors.m3primary }
                StyledText { Layout.fillWidth: true; text: root.comboText(bind.modelData.buttons); font.weight: Font.DemiBold }
                IconButton { icon: "delete"; padding: 2; tooltip: I18n.tr("Xoá tổ hợp này"); onClicked: Gamepads.setBindings(Gamepads.bindings.filter((x, i) => i !== bind.index)) }
            }
            Flow {
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: root.acts
                    Chip {
                        required property var modelData
                        text: modelData.t; icon: modelData.i
                        selected: bind.modelData.action === modelData.v
                        onClicked: root.setAction(bind.index, modelData.v)
                    }
                }
            }
        }
    }
    RowLayout {
        spacing: Theme.spacing.small
        Chip {
            visible: !Gamepads.recording
            icon: "add"; text: I18n.tr("Thêm tổ hợp")
            enabled: Gamepads.devices.length > 0
            onClicked: Gamepads.startRecording()
        }
        StyledText {
            visible: Gamepads.recording
            text: Gamepads.rec.max.length ? root.comboText(Gamepads.rec.max) + " — " + I18n.tr("thả ra để lưu") : I18n.tr("Giữ 1–3 nút trên tay cầm rồi thả ra…")
            color: Theme.colors.m3primary
        }
        Chip { visible: Gamepads.recording; icon: "close"; text: I18n.tr("Huỷ"); onClicked: Gamepads.stopRecording() }
        StyledText {
            visible: Gamepads.devices.length === 0
            text: I18n.tr("Cắm tay cầm để gán nút")
            size: "small"; color: Theme.colors.m3onSurfaceVariant
        }
    }
}
