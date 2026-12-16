import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/dashpins.js" as P

// 6.74: the dashboard's pins (dashboard.pins, lib/dashpins.js) — folders / files open with
// xdg-open, command shortcuts run through sh. "+" adds a folder, a file (file dialog) or a command;
// "Sửa" shows remove / move on each pin.
ColumnLayout {
    id: root
    readonly property var pins: P.clean(Config.get("dashboard.pins", []))
    property bool editing: false
    property bool adding: false          // the add row: folder · file · command
    property bool cmdForm: false         // the command form inside it
    function save(l: var): void { Config.set("dashboard.pins", l); }
    function pickPath(folder: bool): void {
        FilePicker.pick({ folder, title: folder ? I18n.tr("Ghim thư mục") : I18n.tr("Ghim tệp"), start: Paths.home }, p => {
            if (p) root.save(P.add(root.pins, P.fromPath(p, folder)));
        });
        adding = false;
    }
    spacing: Theme.spacing.small

    Flow {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: root.pins
            StyledRect {
                id: pin
                required property var modelData
                required property int index
                implicitWidth: row.implicitWidth + Theme.padding.normal * 2
                implicitHeight: 40
                radius: height / 2
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                StateLayer {
                    id: hl
                    disabled: root.editing
                    onActivated: {
                        Sounds.play("tick");
                        Quickshell.execDetached({ command: P.argv(pin.modelData), workingDirectory: Paths.home });
                        ShellState.close();
                    }
                }
                Tooltip { target: pin; hovered: hl.hovered; text: pin.modelData.target }
                RowLayout {
                    id: row
                    anchors.centerIn: parent
                    spacing: 6
                    IconButton { visible: root.editing && pin.index > 0; icon: "chevron_left"; padding: 2; onClicked: root.save(P.move(root.pins, pin.index, -1)) }
                    MaterialIcon { icon: pin.modelData.icon; fill: 1; color: pin.modelData.kind === "cmd" ? Theme.colors.m3tertiary : Theme.colors.m3primary }
                    StyledText { text: pin.modelData.label; Layout.maximumWidth: 180 }
                    IconButton { visible: root.editing && pin.index < root.pins.length - 1; icon: "chevron_right"; padding: 2; onClicked: root.save(P.move(root.pins, pin.index, 1)) }
                    IconButton { visible: root.editing; icon: "close"; padding: 2; onClicked: root.save(P.remove(root.pins, pin.index)) }
                }
            }
        }
        Chip { visible: root.pins.length < P.MAX; icon: "add"; text: root.pins.length ? "" : I18n.tr("Ghim thư mục, tệp hoặc lệnh"); selected: root.adding; onClicked: { root.adding = !root.adding; root.cmdForm = false; } }
        Chip { visible: root.pins.length > 0; icon: root.editing ? "check" : "edit"; text: root.editing ? I18n.tr("Xong") : I18n.tr("Sửa"); selected: root.editing; onClicked: root.editing = !root.editing }
    }
    RowLayout {
        visible: root.adding && !root.cmdForm
        spacing: Theme.spacing.small
        Chip { icon: "folder"; text: I18n.tr("Thư mục"); onClicked: root.pickPath(true) }
        Chip { icon: "description"; text: I18n.tr("Tệp"); onClicked: root.pickPath(false) }
        Chip { icon: "terminal"; text: I18n.tr("Lệnh"); onClicked: { root.cmdForm = true; cmd.field.forceActiveFocus(); } }
    }
    RowLayout {
        visible: root.adding && root.cmdForm
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        InputPill { id: lbl; Layout.preferredWidth: 180; placeholder: I18n.tr("Nhãn (tuỳ chọn)"); fontSize: Theme.fontSize.normal; onAccepted: cmd.field.forceActiveFocus() }
        InputPill { id: cmd; Layout.fillWidth: true; placeholder: I18n.tr("Lệnh, vd kitty -e btop"); fontSize: Theme.fontSize.normal; onAccepted: ok.clicked() }
        Chip {
            id: ok
            icon: "check"; text: I18n.tr("Thêm")
            onClicked: {
                const p = P.fromCommand(cmd.text, lbl.text);
                if (!p) return;
                root.save(P.add(root.pins, p));
                cmd.text = ""; lbl.text = ""; root.adding = false; root.cmdForm = false;
            }
        }
    }
}
