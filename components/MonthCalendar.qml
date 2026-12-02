import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import "../lib/datefmt.js" as D

// Month grid (Monday first). Scroll or arrows to change month.
ColumnLayout {
    id: root

    property date shown: new Date()
    property bool nav: true            // month title arrows
    readonly property var names: D.NAMES[I18n.lang] || D.NAMES.en   // unknown language → English
    property bool weekdays: true       // T2…CN header
    property bool otherMonths: true    // days of the previous/next month
    readonly property int year: shown.getFullYear()
    readonly property int month: shown.getMonth()
    readonly property var cells: {
        const first = new Date(year, month, 1);
        const offset = (first.getDay() + 6) % 7;
        const out = [];
        for (let i = 0; i < 42; i++) out.push(new Date(year, month, 1 - offset + i));
        return out;
    }
    function shift(d: int): void { shown = new Date(year, month + d, 1); }

    spacing: Theme.spacing.small

    RowLayout {
        Layout.fillWidth: true
        StyledText { Layout.fillWidth: true; text: root.names.MMMM[root.month] + ", " + root.year; font.weight: Font.DemiBold; size: "larger" }
        IconButton { visible: root.nav; icon: "chevron_left"; padding: 2; onClicked: root.shift(-1) }
        IconButton { visible: root.nav; icon: "today"; padding: 2; onClicked: root.shown = new Date() }
        IconButton { visible: root.nav; icon: "chevron_right"; padding: 2; onClicked: root.shift(1) }
    }
    GridLayout {
        columns: 7
        rowSpacing: 2
        columnSpacing: 2
        Repeater {
            model: root.weekdays ? [1, 2, 3, 4, 5, 6, 0].map(i => root.names.ddd[i]) : []
            StyledText { required property string modelData; Layout.preferredWidth: 34; horizontalAlignment: Text.AlignHCenter; text: modelData; size: "small"; color: Theme.colors.m3onSurfaceVariant }
        }
        Repeater {
            model: root.cells
            StyledRect {
                required property var modelData
                readonly property bool today: modelData.toDateString() === new Date().toDateString()
                readonly property bool inMonth: modelData.getMonth() === root.month
                Layout.preferredWidth: 34
                Layout.preferredHeight: 30
                radius: Theme.rounding.full
                color: today ? Theme.colors.m3primary : "transparent"
                StyledText {
                    anchors.centerIn: parent
                    text: parent.modelData.getDate()
                    visible: parent.inMonth || root.otherMonths
                    size: "small"
                    font.weight: parent.today ? Font.Bold : Font.Normal
                    color: parent.today ? Theme.colors.m3onPrimary : parent.inMonth ? Theme.colors.m3onSurface : Theme.colors.m3outline
                }
            }
        }
    }
    WheelStepper { onStep: d => root.shift(-d) }
}
