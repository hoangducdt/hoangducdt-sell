import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/sysinfo.js" as Sys

StyledRect {
    id: root

    property var sources: []
    property var hue: k => Theme.colors.m3primary
    property var nameOf: id => id
    readonly property var view: Sys.perfView(Config.get("dashboard.perf", ({})))

    implicitHeight: tools.implicitHeight + legend.implicitHeight + 110
    radius: Theme.rounding.normal
    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)

    RowLayout {
        id: tools
        anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right; anchors.margins: 6
        spacing: 4
        Repeater {
            model: Sys.SPANS
            Chip {
                required property int modelData
                text: modelData === 60 ? I18n.tr("1 giờ") : I18n.tr("%1 phút").arg(modelData)
                selected: root.view.span === modelData
                onClicked: Config.set("dashboard.perf.span", modelData)
            }
        }
        Item { Layout.fillWidth: true }
        Chip {
            icon: root.view.record ? "radio_button_checked" : "radio_button_unchecked"
            text: I18n.tr("Ghi cả khi đóng")
            tooltip: I18n.tr("Bật: lấy số mỗi 5 giây cả khi không mở màn này, tốn thêm một ít CPU. Tắt: chỗ không lấy số để trống trên đồ thị.")
            selected: root.view.record
            onClicked: Config.set("dashboard.perf.record", !root.view.record)
        }
    }
    Flow {
        id: legend
        anchors.top: tools.bottom; anchors.left: parent.left; anchors.right: parent.right; anchors.margins: 6
        spacing: Theme.spacing.normal
        Repeater {
            model: root.sources
            Row {
                id: mark
                required property string modelData
                required property int index
                spacing: 4
                Rectangle { width: 10; height: 3; radius: 1.5; anchors.verticalCenter: parent.verticalCenter; color: root.hue(mark.index) }
                StyledText { text: root.nameOf(mark.modelData); size: "small"; color: Theme.colors.m3onSurfaceVariant }
            }
        }
    }
    Canvas {
        id: spark
        anchors.top: legend.bottom; anchors.left: parent.left; anchors.right: parent.right; anchors.bottom: parent.bottom
        anchors.margins: Theme.padding.normal
        readonly property int stamp: SysInfo.trailStamp
        readonly property var shown: root.sources
        readonly property int span: root.view.span
        onStampChanged: requestPaint()
        onShownChanged: requestPaint()
        onSpanChanged: requestPaint()
        onPaint: {
            const ctx = getContext("2d"), now = Date.now();
            ctx.reset();
            ctx.lineWidth = 2;
            ctx.lineJoin = "round";
            ctx.lineCap = "round";
            for (let k = 0; k < shown.length; k++) {
                ctx.strokeStyle = root.hue(k);
                for (const line of Sys.trailLines(SysInfo.trail, shown[k], now, span)) {
                    ctx.beginPath();
                    line.forEach((p, i) => {
                        const x = p[0] * width, y = height - p[1] * (height - 2) - 1;
                        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                    });
                    if (line.length === 1) ctx.lineTo(line[0][0] * width + 0.1, height - line[0][1] * (height - 2) - 1);
                    ctx.stroke();
                }
            }
        }
    }
}
