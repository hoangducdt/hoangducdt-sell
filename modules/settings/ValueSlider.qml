import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.components

RowLayout {
    id: root

    property real from: 0
    property real to: 1
    property real stepSize: 0
    property real value: 0
    property string suffix: ""
    property int decimals: 0
    signal moved(real value)

    spacing: Theme.spacing.small
    opacity: enabled ? 1 : 0.38           // a switched-off option's slider looks off
    StyledSlider {
        Layout.preferredWidth: 220
        implicitHeight: 22
        from: root.from
        to: root.to
        stepSize: root.stepSize
        value: root.value
        onMoved: root.moved(value)
    }
    // Editable value: click, type a number, Enter (Esc reverts). Clamped to [from, to].
    StyledRect {
        id: box
        Layout.preferredWidth: Math.max(64, row.implicitWidth + 16)
        implicitHeight: 28
        radius: Theme.rounding.small
        color: input.activeFocus ? Theme.colors.m3surfaceContainerHighest : Qt.alpha(Theme.colors.m3surfaceContainerHighest, 0.5)
        border.width: input.activeFocus ? 1.5 : 0
        border.color: Theme.colors.m3primary
        function commit(): void {
            const v = parseFloat(input.text.replace(",", "."));
            if (isFinite(v)) {
                const k = Math.pow(10, root.decimals);
                const c = Math.round(Math.max(root.from, Math.min(root.to, v)) * k) / k;
                if (c !== root.value) root.moved(c);
            }
            input.text = Qt.binding(() => root.value.toFixed(root.decimals));
        }
        MouseArea { anchors.fill: parent; cursorShape: Qt.IBeamCursor; onClicked: { input.forceActiveFocus(); input.selectAll(); } }
        Row {
            id: row
            anchors.right: parent.right
            anchors.rightMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            spacing: 2
            TextInput {
                id: input
                text: root.value.toFixed(root.decimals)
                color: Theme.colors.m3onSurface
                selectionColor: Theme.colors.m3primary
                selectByMouse: true
                font.family: Theme.fontFamily
                font.pixelSize: Theme.fontSize.small
                horizontalAlignment: TextInput.AlignRight
                validator: RegularExpressionValidator { regularExpression: /-?[0-9]*[.,]?[0-9]*/ }
                onAccepted: { box.commit(); focus = false; }
                onActiveFocusChanged: if (activeFocus) selectAll(); else if (!reverting) box.commit()
                // Esc reverts instead of reaching the panel's Esc shortcut (which would close it and
                // commit the half-typed value on focus loss).
                property bool reverting: false
                Keys.onShortcutOverride: e => e.accepted = (e.key === Qt.Key_Escape)
                Keys.onEscapePressed: { reverting = true; text = Qt.binding(() => root.value.toFixed(root.decimals)); focus = false; reverting = false; }
                Keys.onUpPressed: root.moved(Math.min(root.to, root.value + (root.stepSize || 1)))
                Keys.onDownPressed: root.moved(Math.max(root.from, root.value - (root.stepSize || 1)))
            }
            StyledText { visible: root.suffix !== ""; text: root.suffix.trim(); size: "small"; color: Theme.colors.m3onSurfaceVariant; anchors.baseline: input.baseline }
        }
    }
}
