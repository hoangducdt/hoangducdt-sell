import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../settings"
import "../../lib/widgets.js" as W

// One schema field of a widget's options (lib/widgets.js schema, or the login screen's in
// sddm/hoangducdt/layout.js): toggle (label + switch) · choice / multi (chips; a clock or visualiser
// style: picture tiles) · text · slider. A `rows` field shows only its label (the arranger is
// WidgetOptions'). picked(value) when the user changes it; the host stores it.
ColumnLayout {
    id: of
    property var field: ({})
    property var cur: undefined
    property string type: ""                      // the widget type (picture tiles for its style)
    signal picked(var value)
    function choicesOf(s: var): var {
        if (s.source === "ifaces") return [{ value: "auto", label: I18n.tr("Tự động") }].concat(SysInfo.ifaces.map(i => ({ value: i, label: i })));
        return s.choices ?? [];
    }
    readonly property string kind: field.kind ?? ""
    Layout.fillWidth: true
    spacing: 6

    // toggle: label + switch on one line
    RowLayout {
        visible: of.kind === "toggle"
        Layout.fillWidth: true
        StyledText { Layout.fillWidth: true; text: I18n.tr(of.field.label ?? "") }
        StyledSwitch { checked: of.cur === true; onToggled: of.picked(checked) }
    }
    OptLabel { visible: of.kind !== "toggle"; text: I18n.tr(of.field.label ?? "") }
    // choice / multi: chips
    Flow {
        visible: of.kind === "choice" || of.kind === "multi"
        Layout.fillWidth: true
        spacing: 6
        // a style with a picture (clock / visualiser): tiles instead of chips
        readonly property bool pictured: of.field.key === "style" && ["clock", "visualiser"].includes(of.type)
        Repeater {
            model: parent.pictured ? of.choicesOf(of.field) : []
            StyleSwatch {
                required property var modelData
                type: of.type
                value: modelData.value
                label: I18n.tr(modelData.label)
                selected: of.cur === modelData.value
                onClicked: { Sounds.play("tick"); of.picked(modelData.value); }
            }
        }
        Repeater {
            model: (of.kind === "choice" || of.kind === "multi") && !parent.pictured ? of.choicesOf(of.field) : []
            Chip {
                required property var modelData
                text: I18n.tr(modelData.label)
                selected: of.kind === "multi" ? (of.cur ?? []).includes(modelData.value) : of.cur === modelData.value
                icon: of.kind === "multi" && selected ? "check" : ""
                onClicked: {
                    Sounds.play("tick");
                    of.picked(of.kind === "multi" ? W.toggleMulti(of.cur, modelData.value, of.field.choices.map(c => c.value)) : modelData.value);
                }
            }
        }
    }
    TextBox {
        visible: of.kind === "text"
        Layout.fillWidth: true
        text: of.kind === "text" ? String(of.cur ?? "") : ""
        onCommitted: t => {
            const v = of.field.key === "path" || of.field.key === "disk" ? t.trim().replace(/^~(?=\/|$)/, Paths.home) : t;
            if (v !== of.cur) of.picked(v);
        }
    }
    ValueSlider {
        visible: of.kind === "slider"
        Layout.fillWidth: true
        from: of.field.from ?? 0; to: of.field.to ?? 100; stepSize: of.field.step ?? 1
        value: Number(of.cur ?? 0)
        onMoved: v => of.picked(Math.round(v))
    }
}
