import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components

// Keypad calculator backed by qalc (supports units/currency when typed, e.g. "100 usd to vnd").
ColumnLayout {
    id: root

    property string expr: ""
    spacing: Theme.spacing.normal

    onExprChanged: Calc.evaluate("=" + expr)
    function focusInput(): void { input.forceActiveFocus(); }
    onVisibleChanged: if (visible) { Calc.evaluate("=" + expr); Qt.callLater(focusInput); }
    // The Calc service is shared with the launcher: only trust results for our own query.
    readonly property string result: Calc.query === "=" + expr ? Calc.result : ""

    StyledRect {
        Layout.fillWidth: true
        implicitHeight: 96
        radius: Theme.rounding.large
        color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
        ColumnLayout {
            anchors.fill: parent
            anchors.margins: Theme.padding.large
            spacing: 0
            TextInput {
                id: input
                Keys.onPressed: e => EmacsKeys.handle(input, e, [], false)   // 6.106
                Layout.fillWidth: true
                text: root.expr
                onTextEdited: root.expr = text
                color: Theme.colors.m3onSurfaceVariant
                font.family: Theme.fontFamily
                font.pixelSize: Theme.fontSize.larger
                horizontalAlignment: TextInput.AlignRight
                clip: true
                onAccepted: if (root.result) root.expr = root.result
            }
            StyledText {
                Layout.fillWidth: true
                horizontalAlignment: Text.AlignRight
                text: root.result || " "
                size: "extraLarge"
                font.weight: Font.Bold
                color: Theme.colors.m3primary
            }
        }
    }
    GridLayout {
        Layout.fillWidth: true
        columns: 4
        rowSpacing: Theme.spacing.small
        columnSpacing: Theme.spacing.small
        Repeater {
            model: ["C", "(", ")", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "0", ".", "⌫", "="]
            StyledRect {
                required property string modelData
                readonly property bool op: "÷×−+=".includes(modelData)
                Layout.fillWidth: true
                implicitHeight: 52
                radius: Theme.rounding.large
                color: modelData === "=" ? Theme.colors.m3primary : op ? Theme.tint(Theme.colors.m3secondaryContainer) : Theme.tint(Theme.colors.m3surfaceContainerHigh)
                StyledText {
                    anchors.centerIn: parent
                    text: parent.modelData
                    size: "large"
                    color: parent.modelData === "=" ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface
                }
                StateLayer {
                    onActivated: {
                        Sounds.play("tick");
                        const k = parent.modelData;
                        if (k === "C") root.expr = "";
                        else if (k === "⌫") root.expr = root.expr.slice(0, -1);
                        else if (k === "=") { if (root.result) root.expr = root.result; }
                        else root.expr += ({ "÷": "/", "×": "*", "−": "-" })[k] ?? k;
                    }
                }
            }
        }
    }
    Chip {
        Layout.alignment: Qt.AlignHCenter
        visible: root.result !== ""
        text: I18n.tr("Copy kết quả")
        icon: "content_copy"
        onClicked: Quickshell.execDetached(["wl-copy", "--", root.result])
    }
}
