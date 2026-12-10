import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// A setting row by kind (OptRow: a niri option; RuleProp: a window-rule property): heading,
// description, a switch (in the file / rule or not) and, while on, the control for its kind —
// `control`, from the row's own Components or the shared ones here (boolControl, choiceControl,
// numberControl). value / changed(value): undefined = not set.
StyledRect {
    id: kr
    property var spec: ({})                        // the schema item: label, desc, min, max, step, choices
    property var value: undefined
    property string kind: ""
    property bool on: value !== undefined
    property bool showControl: on
    property string heading: ""
    property Component control: null
    signal changed(var value)                      // undefined = take it out
    signal switched(bool checked)

    readonly property Component boolControl: boolC
    readonly property Component choiceControl: choiceC
    readonly property Component numberControl: numC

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
                StyledText { text: kr.heading; font.weight: kr.on ? Font.DemiBold : Font.Normal }
                StyledText { Layout.fillWidth: true; text: I18n.tr(kr.spec.desc ?? ""); size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap }
            }
            StyledSwitch { checked: kr.on; onToggled: kr.switched(checked) }
        }
        Loader {
            Layout.fillWidth: true
            active: kr.showControl && kr.control !== null
            visible: active
            sourceComponent: kr.control
        }
    }

    Component { id: boolC; Segmented { options: [{ value: true, label: I18n.tr("Có") }, { value: false, label: I18n.tr("Không") }]; value: kr.value === true; onPicked: v => kr.changed(v) } }
    Component { id: choiceC; Segmented { options: (kr.spec.choices ?? []).map(c => ({ value: c, label: c })); value: kr.value; onPicked: v => kr.changed(v) } }
    // a number on the step's grid, rounded to the digits shown (no 0.15000000000000002 written out)
    Component {
        id: numC
        ValueSlider {
            readonly property real step: kr.spec.step ?? (kr.kind === "int" ? 1 : 0.05)
            from: kr.spec.min ?? 0; to: kr.spec.max ?? 100; stepSize: step
            decimals: step >= 1 ? 0 : (step >= 0.1 ? 1 : 2)
            value: Number(kr.value) || 0
            onMoved: v => kr.changed(Number((Math.round(v / step) * step).toFixed(decimals)))
        }
    }
}
