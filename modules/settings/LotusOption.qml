import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// One Lotus option (lib/lotus.js), drawn by its kind: enum → chips, bool → switch (with its mode
// shortcut key beside it when it has a pair), int → slider, text / keys → a field.
SettingRow {
    id: root
    property var opt: ({})
    readonly property string kind: opt.kind ?? "text"
    readonly property string value: kind === "keys" ? Fcitx.lotusKey(opt.key, opt.def ?? "") : Fcitx.lotus(opt.key, opt.def ?? "")
    readonly property var pairOpt: opt.pair ? { key: opt.pair, def: "" } : null

    icon: kind === "bool" ? "toggle_on" : kind === "enum" ? "list" : kind === "int" ? "timer" : "keyboard"
    title: opt.label ?? opt.key
    description: opt.desc ?? ""

    Segmented {
        visible: root.kind === "enum" && (root.opt.values ?? []).length <= 4
        options: visible ? root.opt.values.map(v => ({ value: v.value, label: I18n.tr(v.label) })) : []
        value: root.value
        onPicked: v => Fcitx.setLotus(root.opt.key, v)
    }
    ChipPicker {
        visible: root.kind === "enum" && (root.opt.values ?? []).length > 4
        Layout.preferredWidth: 420
        options: visible ? root.opt.values.map(v => ({ value: v.value, label: I18n.tr(v.label) })) : []
        value: root.value
        onPicked: v => Fcitx.setLotus(root.opt.key, v)
    }
    // a mode's own shortcut (pressed after the mode menu key)
    StyledText { visible: !!root.pairOpt; text: I18n.tr("phím"); size: "small"; color: Theme.colors.m3outline }
    TextBox {
        visible: !!root.pairOpt
        boxWidth: 60
        text: root.pairOpt ? Fcitx.lotus(root.opt.pair, "") : ""
        onCommitted: t => Fcitx.setLotus(root.opt.pair, t.trim())
    }
    StyledSwitch {
        visible: root.kind === "bool"
        checked: root.value === "True"
        onToggled: Fcitx.setLotus(root.opt.key, checked ? "True" : "False")
    }
    ValueSlider {
        visible: root.kind === "int"
        from: root.opt.min ?? 0; to: root.opt.max ?? 100; stepSize: 1; suffix: root.opt.unit ?? ""
        value: parseInt(root.value) || 0
        onMoved: v => Fcitx.setLotus(root.opt.key, String(Math.round(v)))
    }
    TextBox {
        visible: root.kind === "text" || root.kind === "keys"
        boxWidth: root.kind === "keys" ? 140 : 320
        text: root.value
        onCommitted: t => root.kind === "keys" ? Fcitx.setLotusKey(root.opt.key, t.trim()) : Fcitx.setLotus(root.opt.key, t.trim())
    }
}
