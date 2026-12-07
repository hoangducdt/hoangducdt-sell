import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/winrules.js" as R

// One window-rule property: name, description, a switch (in the rule or not) and, while on, the
// control for its kind (bool · number · text · choice · size · position · deco · shadow · effect).
StyledRect {
    id: row
    property var prop: ({})
    property var value: undefined                  // undefined = not in the rule
    signal changed(var value)                      // undefined = take it out
    readonly property bool on: value !== undefined
    readonly property string kind: prop.kind ?? "bool"
    function put(k: string, v: var): void { const o = Object.assign({}, row.value); o[k] = v; row.changed(o); }

    implicitHeight: rc.implicitHeight + 16
    radius: Theme.rounding.normal
    color: on ? Qt.alpha(Theme.colors.m3primary, 0.06) : "transparent"

    ColumnLayout {
        id: rc
        anchors.left: parent.left; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
        anchors.leftMargin: 10; anchors.rightMargin: 10
        spacing: 6
        RowLayout {
            Layout.fillWidth: true
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 0
                StyledText { text: I18n.tr(row.prop.label) + "  ·  " + row.prop.key; font.weight: row.on ? Font.DemiBold : Font.Normal }
                StyledText { Layout.fillWidth: true; text: I18n.tr(row.prop.desc); size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap }
            }
            StyledSwitch { checked: row.on; onToggled: row.changed(checked ? R.defaultOf(row.prop.key) : undefined) }
        }
        // the value, by kind (only while the property is in the rule)
        Loader {
            Layout.fillWidth: true
            active: row.on
            visible: active
            sourceComponent: ({ bool: boolC, number: numberC, text: textC, choice: choiceC, size: sizeC, position: posC, deco: decoC, shadow: decoC, effect: effectC })[row.kind] ?? null
        }
    }

    Component { id: boolC; Segmented { options: [{ value: true, label: I18n.tr("Có") }, { value: false, label: I18n.tr("Không") }]; value: row.value === true; onPicked: v => row.changed(v) } }
    Component { id: numberC; ValueSlider { from: row.prop.min ?? 0; to: row.prop.max ?? 100; stepSize: row.prop.step ?? 1; decimals: (row.prop.step ?? 1) < 1 ? 2 : 0; value: Number(row.value) || 0; onMoved: v => row.changed(Math.round(v / (row.prop.step ?? 1)) * (row.prop.step ?? 1)) } }
    Component { id: textC; TextBox { boxWidth: 260; text: String(row.value ?? ""); placeholder: row.prop.key === "open-on-output" ? "DP-1" : ""; onCommitted: t => row.changed(t.trim()) } }
    Component { id: choiceC; Segmented { options: (row.prop.choices ?? []).map(c => ({ value: c, label: c })); value: row.value; onPicked: v => row.changed(v) } }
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
