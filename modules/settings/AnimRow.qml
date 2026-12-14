import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/nirianim.js" as A

// One niri animation: name, description, a switch (niri's default / tuned here), and while tuned:
// off · spring (damping ratio, stiffness) · curve (duration, curve) with a live preview track.
StyledRect {
    id: row
    property var anim: ({})
    property var value: undefined                  // undefined = niri's default
    property real slowdown: 1
    readonly property string title: I18n.tr(row.anim.label ?? "")   // what a Settings search jump looks for
    signal changed(var value)                      // undefined = back to niri's default
    readonly property bool on: value !== undefined
    readonly property string mode: !on ? "" : value.off ? "off" : value.kind
    function put(k: string, v: var): void { const o = Object.assign({}, row.value); o[k] = v; row.changed(o); preview.play(); }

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
                StyledText { text: I18n.tr(row.anim.label) + "  ·  " + row.anim.key; font.weight: row.on ? Font.DemiBold : Font.Normal }
                StyledText { Layout.fillWidth: true; text: row.on ? I18n.tr(row.anim.desc) : I18n.tr(row.anim.desc) + I18n.tr(" — đang dùng mặc định của niri"); size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap }
            }
            StyledSwitch { checked: row.on; onToggled: row.changed(checked ? A.defaultOf("spring") : undefined) }
        }
        Segmented {
            visible: row.on
            options: [{ value: "spring", label: I18n.tr("Lò xo") }, { value: "easing", label: I18n.tr("Đường cong") }, { value: "off", label: I18n.tr("Tắt") }]
            value: row.mode
            onPicked: v => { row.changed(v === "off" ? { off: true } : Object.assign(A.defaultOf(v), row.value?.effect ? { effect: row.value.effect } : {})); preview.play(); }   // keeps the open/close style
        }
        GridLayout {
            visible: row.mode === "spring"
            Layout.fillWidth: true
            columns: 2
            columnSpacing: 10
            StyledText { text: I18n.tr("Độ giảm chấn"); size: "small" }
            ValueSlider { Layout.fillWidth: true; from: 0.1; to: 2; stepSize: 0.05; decimals: 2; value: row.value?.["damping-ratio"] ?? 1; onMoved: v => row.put("damping-ratio", Math.round(v * 100) / 100) }
            StyledText { text: I18n.tr("Độ cứng"); size: "small" }
            ValueSlider { Layout.fillWidth: true; from: 50; to: 3000; stepSize: 10; value: row.value?.stiffness ?? 800; onMoved: v => row.put("stiffness", Math.round(v)) }
        }
        GridLayout {
            visible: row.mode === "easing"
            Layout.fillWidth: true
            columns: 2
            columnSpacing: 10
            StyledText { text: I18n.tr("Thời gian"); size: "small" }
            ValueSlider { Layout.fillWidth: true; from: 50; to: 1500; stepSize: 10; suffix: " ms"; value: row.value?.["duration-ms"] ?? 250; onMoved: v => row.put("duration-ms", Math.round(v)) }
            StyledText { text: I18n.tr("Đường cong"); size: "small" }
            Segmented { options: A.CURVES.concat(row.value?.bezier ? ["cubic-bezier"] : []).map(c => ({ value: c, label: c })); value: row.value?.curve ?? "ease-out-cubic"; onPicked: v => row.put("curve", v) }
        }
        // the preview: a dot crossing the track the way niri will move it (click to replay)
        StyledRect {
            id: preview
            visible: row.mode === "spring" || row.mode === "easing"
            Layout.fillWidth: true
            implicitHeight: 26
            radius: 13
            color: Theme.colors.m3surfaceContainerHighest
            property real t: 0
            property real pos: 0
            readonly property real length: row.mode === "spring" ? A.springDuration(row.value["damping-ratio"], row.value.stiffness, row.value.epsilon) : (row.value?.["duration-ms"] ?? 250) / 1000
            function play(): void { t = 0; pos = 0; frames.running = visible; }
            FrameAnimation {
                id: frames
                running: false          // (started by play(), stops itself once the dot has arrived)
                onTriggered: {
                    preview.t += frameTime / Math.max(0.1, row.slowdown);
                    const v = row.value ?? {};
                    preview.pos = row.mode === "spring" ? A.springAt(preview.t, v["damping-ratio"], v.stiffness) : A.easeAt(preview.t / preview.length, v.curve, v.bezier);
                    if (preview.t >= preview.length + 0.3) { preview.pos = 1; running = false; }
                }
            }
            Rectangle {
                width: 18; height: 18; radius: 9
                anchors.verticalCenter: parent.verticalCenter
                x: 4 + preview.pos * (preview.width - width - 8)
                color: Theme.colors.m3primary
            }
            StyledText { anchors.right: parent.right; anchors.rightMargin: 10; anchors.verticalCenter: parent.verticalCenter; text: Math.round(preview.length * row.slowdown * 1000) + " ms · " + I18n.tr("bấm để xem lại"); size: "small"; color: Theme.colors.m3outline }
            StateLayer { radius: preview.radius; onActivated: preview.play() }
        }
    }
}
