import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// One niri option (lib/niriopts.js schema item): name, description, a switch (in the file or not)
// and, while on, the control for its kind (int/float slider · colour · text · path · choice · xy · widths).
StyledRect {
    id: row
    property var item: ({})
    property var value: undefined                  // undefined = not in the file (niri's default)
    readonly property string title: I18n.tr(row.item.label ?? "")   // what a Settings search jump looks for
    signal changed(var value)                      // undefined = take it out
    readonly property string kind: item.kind ?? "flag"
    readonly property bool on: kind === "flag" ? value === true : value !== undefined
    property bool picking: false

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
                StyledText { text: I18n.tr(row.item.label) + "  ·  " + row.item.key.split(".").pop(); font.weight: row.on ? Font.DemiBold : Font.Normal }
                StyledText { Layout.fillWidth: true; text: I18n.tr(row.item.desc); size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap }
            }
            StyledSwitch {
                checked: row.on
                onToggled: row.changed(row.kind === "flag" ? checked : (checked ? JSON.parse(JSON.stringify(row.item.def ?? "")) : undefined))
            }
        }
        Loader {
            Layout.fillWidth: true
            active: row.on && row.kind !== "flag"
            visible: active
            sourceComponent: ({ bool: boolC, int: numC, float: numC, color: colorC, text: textC, path: pathC, choice: choiceC, xy: xyC, widths: widthsC })[row.kind] ?? null
        }
    }

    Component { id: boolC; Segmented { options: [{ value: true, label: I18n.tr("Có") }, { value: false, label: I18n.tr("Không") }]; value: row.value === true; onPicked: v => row.changed(v) } }
    Component {
        id: numC
        ValueSlider {
            readonly property real step: row.item.step ?? (row.kind === "int" ? 1 : 0.05)
            from: row.item.min ?? 0; to: row.item.max ?? 100; stepSize: step
            decimals: step >= 1 ? 0 : (step >= 0.1 ? 1 : 2)
            value: Number(row.value) || 0
            onMoved: v => row.changed(row.kind === "int" ? Math.round(v) : Math.round(v / step) * step)
        }
    }
    Component {
        id: colorC
        ColumnLayout {
            RowLayout {
                Rectangle {
                    implicitWidth: 30; implicitHeight: 30; radius: 8
                    color: /^(#|transparent$)/.test(String(row.value)) ? row.value : "transparent"
                    border.width: 1; border.color: Theme.colors.m3outline
                    StateLayer { radius: 8; onActivated: row.picking = !row.picking }
                }
                TextBox { boxWidth: 160; text: String(row.value ?? ""); placeholder: "#rrggbbaa"; onCommitted: t => { if (t.trim()) row.changed(t.trim()); } }
                Chip { text: "transparent"; visible: row.item.key === "layout.background-color"; onClicked: row.changed("transparent") }
            }
            ColorPicker {
                visible: row.picking
                Layout.fillWidth: true
                value: /^#[0-9a-fA-F]{6}/.test(String(row.value)) ? String(row.value).slice(0, 7) : "#808080"
                // keep the alpha the user gave (#rrggbbaa)
                onPicked: hex => row.changed(hex + (/^#[0-9a-fA-F]{8}$/.test(String(row.value)) ? String(row.value).slice(7) : ""))
            }
        }
    }
    Component { id: textC; TextBox { boxWidth: 300; text: String(row.value ?? ""); onCommitted: t => row.changed(t.trim()) } }
    Component {
        id: pathC
        RowLayout {
            Segmented {
                options: [{ value: false, label: I18n.tr("Chỉ clipboard") }, { value: true, label: I18n.tr("Lưu file") }]
                value: row.value !== null
                onPicked: v => row.changed(v ? row.item.def : null)
            }
            TextBox { visible: row.value !== null; Layout.fillWidth: true; boxWidth: 420; text: String(row.value ?? ""); onCommitted: t => { if (t.trim()) row.changed(t.trim()); } }
        }
    }
    Component { id: choiceC; Segmented { options: (row.item.choices ?? []).map(c => ({ value: c, label: c })); value: row.value; onPicked: v => row.changed(v) } }
    Component {
        id: xyC
        RowLayout {
            StyledText { text: "x"; size: "small" }
            ValueSlider { Layout.fillWidth: true; from: row.item.min ?? -50; to: row.item.max ?? 50; stepSize: 1; value: row.value?.x ?? 0; onMoved: v => row.changed({ x: Math.round(v), y: row.value?.y ?? 0 }) }
            StyledText { text: "y"; size: "small" }
            ValueSlider { Layout.fillWidth: true; from: row.item.min ?? -50; to: row.item.max ?? 50; stepSize: 1; value: row.value?.y ?? 0; onMoved: v => row.changed({ x: row.value?.x ?? 0, y: Math.round(v) }) }
        }
    }
    // a list of widths/heights: each a proportion of the screen or fixed pixels, drawn as a bar
    Component {
        id: widthsC
        ColumnLayout {
            spacing: 4
            function put(i: int, w: var): void { const l = row.value.slice(); if (w) l[i] = w; else l.splice(i, 1); row.changed(l); }
            Repeater {
                model: row.value ?? []
                RowLayout {
                    id: wr
                    required property var modelData
                    required property int index
                    readonly property bool fixed: modelData.kind === "fixed"
                    Layout.fillWidth: true
                    Rectangle {
                        implicitWidth: 90; implicitHeight: 16; radius: 4
                        color: Theme.colors.m3surfaceContainerHighest
                        Rectangle { width: parent.width * Math.min(1, wr.fixed ? wr.modelData.v / 2560 : wr.modelData.v); height: parent.height; radius: 4; color: Theme.colors.m3primary }
                    }
                    Segmented {
                        options: [{ value: false, label: "%" }, { value: true, label: "px" }]
                        value: wr.fixed
                        onPicked: v => parent.parent.put(wr.index, v ? { kind: "fixed", v: 1200 } : { kind: "proportion", v: 0.5 })
                    }
                    ValueSlider {
                        Layout.fillWidth: true
                        from: wr.fixed ? 100 : 0.1; to: wr.fixed ? 4000 : 1; stepSize: wr.fixed ? 10 : 0.01; decimals: wr.fixed ? 0 : 2
                        value: wr.modelData.v
                        onMoved: v => parent.parent.put(wr.index, { kind: wr.modelData.kind, v: wr.fixed ? Math.round(v) : Math.round(v * 100000) / 100000 })
                    }
                    IconButton { icon: "close"; padding: 4; onClicked: parent.parent.put(wr.index, null) }
                }
            }
            Chip { text: I18n.tr("Thêm mức"); icon: "add"; onClicked: row.changed((row.value ?? []).concat([{ kind: "proportion", v: 0.5 }])) }
        }
    }
}
