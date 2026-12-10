import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/winrules.js" as R

// One window-rule property (lib/winrules.js schema) on KindRow: its own controls are text · size ·
// position · deco · shadow · effect (bool / choice / number: KindRow's).
KindRow {
    id: row
    property var prop: ({})
    function put(k: string, v: var): void { const o = Object.assign({}, row.value); o[k] = v; row.changed(o); }
    spec: prop
    kind: prop.kind ?? "bool"
    heading: I18n.tr(row.prop.label ?? "") + "  ·  " + (row.prop.key ?? "")
    control: ({ bool: boolControl, number: numberControl, text: textC, choice: choiceControl, size: sizeC, position: posC, deco: decoC, shadow: decoC, effect: effectC })[kind] ?? null
    onSwitched: checked => row.changed(checked ? R.defaultOf(row.prop.key) : undefined)

    Component { id: textC; TextBox { boxWidth: 260; text: String(row.value ?? ""); placeholder: row.prop.key === "open-on-output" ? "DP-1" : ""; onCommitted: t => row.changed(t.trim()) } }
    Component {
        id: sizeC
        RowLayout {
            readonly property bool fixed: row.value?.fixed !== undefined
            Segmented { options: [{ value: false, label: I18n.tr("Tỉ lệ") }, { value: true, label: I18n.tr("Pixel") }]; value: parent.fixed; onPicked: v => row.changed(v ? { fixed: 1000 } : { proportion: 0.5 }) }
            ValueSlider {
                Layout.fillWidth: true
                from: parent.fixed ? 100 : 0.1; to: parent.fixed ? 4000 : 1; stepSize: parent.fixed ? 10 : 0.05; decimals: parent.fixed ? 0 : 2
                value: parent.fixed ? row.value.fixed : (row.value?.proportion ?? 0.5)
                onMoved: v => row.changed(parent.fixed ? { fixed: Math.round(v) } : { proportion: Math.round(v * 100) / 100 })
            }
        }
    }
    Component {
        id: posC
        ColumnLayout {
            Segmented {
                options: ["top-left", "top-right", "bottom-left", "bottom-right"].map(c => ({ value: c, label: c }))
                value: row.value?.["relative-to"] ?? "top-left"
                onPicked: v => row.put("relative-to", v)
            }
            RowLayout {
                StyledText { text: "x"; size: "small" }
                ValueSlider { Layout.fillWidth: true; from: 0; to: 3000; stepSize: 1; value: row.value?.x ?? 0; onMoved: v => row.put("x", Math.round(v)) }
                StyledText { text: "y"; size: "small" }
                ValueSlider { Layout.fillWidth: true; from: 0; to: 2000; stepSize: 1; value: row.value?.y ?? 0; onMoved: v => row.put("y", Math.round(v)) }
            }
        }
    }
    // border / focus ring / shadow: off, or on with its numbers and colours
    Component {
        id: decoC
        ColumnLayout {
            readonly property bool off: row.value?.off === true
            readonly property bool shadow: row.kind === "shadow"
            Segmented { options: [{ value: true, label: I18n.tr("Tắt") }, { value: false, label: I18n.tr("Bật") }]; value: parent.off; onPicked: v => row.changed(v ? { off: true } : R.defaultOf(row.prop.key)) }
            RowLayout {
                visible: !parent.off && !parent.shadow
                StyledText { text: I18n.tr("Độ dày"); size: "small" }
                ValueSlider { Layout.fillWidth: true; from: 0; to: 16; stepSize: 1; value: row.value?.width ?? 2; onMoved: v => row.put("width", Math.round(v)) }
            }
            RowLayout {
                visible: !parent.off && parent.shadow
                StyledText { text: I18n.tr("Độ mềm"); size: "small" }
                ValueSlider { Layout.fillWidth: true; from: 0; to: 100; stepSize: 1; value: row.value?.softness ?? 30; onMoved: v => row.put("softness", Math.round(v)) }
                StyledText { text: I18n.tr("Độ lan"); size: "small" }
                ValueSlider { Layout.fillWidth: true; from: 0; to: 50; stepSize: 1; value: row.value?.spread ?? 5; onMoved: v => row.put("spread", Math.round(v)) }
            }
            Flow {
                visible: !parent.off
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: parent.parent.shadow ? ["color"] : ["active-color", "inactive-color", "urgent-color"]
                    RowLayout {
                        required property string modelData
                        StyledText { text: modelData; size: "small" }
                        Rectangle { implicitWidth: 18; implicitHeight: 18; radius: 9; color: row.value?.[modelData] || "transparent"; border.width: 1; border.color: Theme.colors.m3outline }
                        TextBox { boxWidth: 120; text: row.value?.[modelData] ?? ""; placeholder: "#1a8fff"; onCommitted: t => { const o = Object.assign({}, row.value); if (t.trim()) o[modelData] = t.trim(); else delete o[modelData]; row.changed(o); } }
                    }
                }
            }
        }
    }
    Component {
        id: effectC
        RowLayout {
            StyledText { text: "blur"; size: "small" }
            StyledSwitch { checked: row.value?.blur === true; onToggled: row.put("blur", checked) }
            StyledText { text: "xray"; size: "small" }
            StyledSwitch { checked: row.value?.xray === true; onToggled: row.put("xray", checked) }
        }
    }
}
