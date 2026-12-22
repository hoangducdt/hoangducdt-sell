import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/binds.js" as Binds
import "../../lib/bindedit.js" as Be
import "../../lib/launcher.js" as L

ColumnLayout {
    id: root
    property var conflictOf: k => null
    signal done()

    property string kind: "niri"
    property string action: ""
    property var app: null
    property string filter: ""
    readonly property bool listed: kind === "niri" || kind === "shell"
    readonly property string argKind: kind === "niri" ? (Be.ARG[action] ?? "") : ""
    readonly property string body: kind === "niri" ? Be.niriBody(action, arg.text) : kind === "shell" ? Be.shellBody(action)
        : kind === "app" ? (app?.command?.length ? Be.argvBody(app.runInTerminal ? L.terminalArgv(Config.terminal(), app.command) : app.command) : "") : Be.commandBody(cmd.text)
    readonly property var actions: {
        const from = kind === "shell" ? Binds.SHELL : Binds.NIRI, q = filter.trim().toLowerCase();
        return Object.keys(from).map(id => ({ id, label: I18n.tr(from[id]).replace("%1", "…") })).filter(a => !q || (a.label + " " + a.id).toLowerCase().includes(q));
    }
    Layout.fillWidth: true
    spacing: Theme.spacing.small
    onVisibleChanged: if (visible) { action = ""; app = null; filter = ""; cmd.text = ""; arg.text = ""; title.text = ""; }

    SettingRow {
        icon: "add_circle"; title: I18n.tr("1. Chọn việc")
        Segmented {
            options: [{ value: "niri", label: I18n.tr("Cửa sổ, workspace") }, { value: "shell", label: "Sell" }, { value: "app", label: I18n.tr("Mở ứng dụng") }, { value: "command", label: I18n.tr("Chạy lệnh") }]
            value: root.kind
            onPicked: v => { root.kind = v; root.action = ""; root.filter = ""; }
        }
    }
    InputPill {
        visible: root.listed && root.action === ""
        Layout.fillWidth: true; implicitHeight: 36; fontSize: Theme.fontSize.normal
        placeholder: I18n.tr("Lọc danh sách việc")
        text: root.filter
        onTextChanged: root.filter = text
    }
    Flow {
        visible: root.listed && root.action === ""
        Layout.fillWidth: true
        spacing: 6
        Repeater {
            model: root.actions
            Chip {
                required property var modelData
                text: modelData.label
                onClicked: { arg.text = ""; root.action = modelData.id; }
            }
        }
    }
    SettingRow {
        visible: root.listed && root.action !== ""
        icon: "check_circle"; title: root.actions.find(a => a.id === root.action)?.label ?? ""
        description: root.action
        Chip { text: I18n.tr("Chọn việc khác"); icon: "swap_horiz"; onClicked: root.action = "" }
    }
    AppPicker {
        visible: root.kind === "app" && !root.app
        Layout.fillWidth: true
        title: ""; includeRunning: false; maxListHeight: 240
        placeholder: I18n.tr("Gõ tên ứng dụng để lọc")
        onPickedEntry: e => root.app = e
    }
    SettingRow {
        visible: root.kind === "app" && !!root.app
        icon: "apps"; title: root.app?.name ?? ""
        description: (root.app?.command ?? []).join(" ")
        Chip { text: I18n.tr("Chọn ứng dụng khác"); icon: "swap_horiz"; onClicked: root.app = null }
    }
    SettingRow {
        visible: root.kind === "command"
        icon: "terminal"; title: I18n.tr("Lệnh"); description: I18n.tr("Chạy bằng sh, vd. kitty -e btop")
        InputPill { id: cmd; Layout.preferredWidth: 380; implicitHeight: 36; fontSize: Theme.fontSize.normal; placeholder: "kitty -e btop" }
    }
    SettingRow {
        visible: root.argKind === "layout"
        icon: "swap_horiz"; title: I18n.tr("Chiều chuyển")
        Segmented { options: [{ value: "", label: I18n.tr("Kiểu kế tiếp") }, { value: "prev", label: I18n.tr("Kiểu trước đó") }]; value: arg.text; onPicked: v => arg.text = v }
    }
    SettingRow {
        visible: root.argKind !== "" && root.argKind !== "layout"
        icon: "tune"; title: root.argKind === "size" ? I18n.tr("Kích thước") : I18n.tr("Workspace")
        description: root.argKind === "size" ? I18n.tr("50% · +10% · -10% · 800 (px)") : I18n.tr("Số thứ tự hoặc tên workspace")
        InputPill { id: arg; Layout.preferredWidth: 160; implicitHeight: 36; fontSize: Theme.fontSize.normal; placeholder: root.argKind === "size" ? "+10%" : "1"; error: text !== "" && root.body === "" }
    }
    SettingRow {
        visible: root.kind === "app" || root.kind === "command"
        icon: "label"; title: I18n.tr("Tên trong bảng phím tắt"); description: I18n.tr("Bỏ trống thì dùng tên ứng dụng hoặc chính lệnh đó")
        InputPill { id: title; Layout.preferredWidth: 260; implicitHeight: 36; fontSize: Theme.fontSize.normal; placeholder: root.kind === "app" ? root.app?.name ?? "" : cmd.text }
    }
    StyledText { text: root.body === "" ? I18n.tr("2. Chọn việc ở trên trước, rồi đặt phím") : I18n.tr("2. Bấm tổ hợp phím rồi Lưu"); font.weight: Font.DemiBold; color: root.body === "" ? Theme.colors.m3outline : Theme.colors.m3onSurface }
    BindEditor {
        visible: root.visible && root.body !== ""
        conflictOf: root.conflictOf
        grab: (root.argKind === "" || root.argKind === "layout") && root.kind !== "command"
        onSaved: k => {
            const name = title.text.trim() || (root.kind === "app" ? root.app.name : root.kind === "command" ? cmd.text.trim() : "");
            if (NiriBinds.add(k, root.body, name)) root.done();
        }
    }
}
