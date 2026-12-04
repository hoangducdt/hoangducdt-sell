import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/nirianim.js" as A
import "../../../lib/kdl.js" as Kdl

// niri animations (the animation file of the niri config): all off, slow-down, then each animation
// as a row — niri's default, or tuned (spring / curve / off) with a preview of its motion.
// Written through scripts/niri-cfg-write.sh (backup, validated by niri before it is kept).
ColumnLayout {
    id: page

    property var model: ({ off: false, slowdown: null, anims: {}, extra: [] })
    // the file as NiriCfg holds it (watched, re-read after a rejected save); edits are sent once
    // they rest, as a whole new text, through NiriCfg's queue (niri-cfg-write.sh: backup + validate)
    property bool loaded: false
    property bool dirty: false
    function reload(): void {
        if (NiriCfg.texts["animation"] === undefined) return;
        model = A.parse(NiriCfg.text("animation"), Kdl.parse);
        loaded = true;
    }
    function edit(m: var): void { model = m; dirty = true; saveLater.restart(); }
    Connections { target: NiriCfg; function onTextsChanged() { if (!page.dirty && !NiriCfg.busy) page.reload(); } }
    function withKey(k: string, v: var): var { const m = Object.assign({}, model); m[k] = v; return m; }

    spacing: Theme.spacing.small
    Component.onCompleted: reload()

    Timer {
        id: saveLater
        interval: 700
        onTriggered: { const t = A.serialize(page.model); page.dirty = false; NiriCfg.edit("animation", () => t); }
    }

    SectionTitle { text: "Hiệu ứng" }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Hiệu ứng chuyển động của niri. Lưu vào ~/.config/niri/") + (NiriCfg.files["animation"] ?? "cfg/animation.kdl") + I18n.tr(" — có sao lưu, niri kiểm tra trước khi giữ.")
    }
    StyledText { visible: NiriCfg.message !== ""; text: NiriCfg.message; size: "small"; color: NiriCfg.messageOk ? Theme.colors.m3primary : Theme.colors.m3error; Layout.fillWidth: true; wrapMode: Text.Wrap }

    RowLayout {
        visible: page.loaded
        Layout.fillWidth: true
        ColumnLayout {
            Layout.fillWidth: true
            spacing: 0
            StyledText { text: I18n.tr("Tắt mọi hiệu ứng"); font.weight: Font.DemiBold }
            StyledText { Layout.fillWidth: true; text: I18n.tr("Cửa sổ, workspace đổi ngay không chuyển động"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
        }
        StyledSwitch { checked: page.model.off; onToggled: page.edit(page.withKey("off", checked)) }
    }
    RowLayout {
        visible: page.loaded && !page.model.off
        Layout.fillWidth: true
        StyledText { text: I18n.tr("Làm chậm toàn bộ (×)"); Layout.fillWidth: true }
        ValueSlider { from: 0.25; to: 5; stepSize: 0.25; decimals: 2; value: page.model.slowdown ?? 1; onMoved: v => page.edit(page.withKey("slowdown", Math.abs(v - 1) < 0.01 ? null : v)) }
    }
    // window open / close styles (a niri custom-shader each); close follows open while they match
    function pickEffect(which: string, id: string): void {
        const a = Object.assign({}, page.model.anims), key = "window-" + which;
        const set = (k, w) => { if (id === "niri") delete a[k]; else a[k] = A.effectAnim(id, w); };
        if (which === "open" && A.effectOf(a["window-close"]) === A.effectOf(a["window-open"])) set("window-close", "close");
        set(key, which);
        page.edit(page.withKey("anims", a));
    }
    Repeater {
        model: page.loaded && !page.model.off ? A.EFFECT_SIDES : []
        ColumnLayout {
            id: fx
            required property var modelData
            readonly property string current: A.effectOf(page.model.anims["window-" + modelData.which])
            Layout.fillWidth: true
            spacing: 4
            StyledText { text: I18n.tr(fx.modelData.label); font.weight: Font.DemiBold }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr(fx.modelData.desc) + (fx.current === "custom" ? I18n.tr(" — đang dùng shader riêng (giữ nguyên tới khi chọn kiểu khác)") : fx.current === "plain" ? I18n.tr(" — đang chỉnh thời gian riêng, không có shader") : "")
            }
            TilePicker {
                options: A.EFFECT_OPTIONS
                value: fx.current
                tileWidth: 128
                previewHeight: 60
                preview: Component {
                    EffectPreview {
                        effect: parent.optValue
                        which: fx.modelData.which
                        playing: parent.optSelected
                        width: parent.availWidth; height: parent.availHeight
                    }
                }
                onPicked: v => page.pickEffect(fx.modelData.which, v)
            }
        }
    }
    Repeater {
        model: page.loaded && !page.model.off ? A.ANIMS : []
        AnimRow {
            required property var modelData
            Layout.fillWidth: true
            anim: modelData
            value: page.model.anims[modelData.key]
            slowdown: page.model.slowdown ?? 1
            onChanged: v => { const a = Object.assign({}, page.model.anims); if (v === undefined) delete a[modelData.key]; else a[modelData.key] = v; page.edit(page.withKey("anims", a)); }
        }
    }
    StyledText { visible: page.model.extra.length > 0; text: I18n.tr("Giữ nguyên: ") + page.model.extra.join(" · "); size: "small"; color: Theme.colors.m3outline; Layout.fillWidth: true; wrapMode: Text.Wrap }
}
