import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/winrules.js" as R
import "../../../lib/kdl.js" as Kdl

ColumnLayout {
    id: page

    property var model: ({ rules: [], other: "" })
    property string app: ""
    readonly property var groups: R.apps(model)
    readonly property var current: groups.find(g => g.key === app) ?? null

    function entryOf(id: string): var { return id === "*" ? null : Apps.lookup(id); }
    function nameOf(id: string): string {
        if (id === "*") return I18n.tr("Mọi cửa sổ");
        if (/steam_app/.test(id)) return I18n.tr("Game Steam (Proton)");
        return entryOf(id)?.name ?? id;
    }
    property bool loaded: false
    property bool dirty: false
    function reload(): void {
        if (NiriCfg.texts["rules"] === undefined) return;
        base = NiriCfg.text("rules");
        model = R.merge(R.parse(base, Kdl.parse));
        steps = [];
        loaded = true;
    }
    property string base: ""
    property var steps: []
    function edit(op: var): void { steps = steps.concat([R.step(model, op)]); model = R.change(model, op); dirty = true; saveLater.restart(); }
    Connections { target: NiriCfg; function onTextsChanged() { if (!page.dirty && !NiriCfg.busy) page.reload(); } function onJobDone(key: string) { if (key === "rules" && !page.dirty) page.reload(); } }

    spacing: Theme.spacing.small
    Component.onCompleted: reload()

    SaveTimer {
        id: saveLater
        interval: 700
        onTriggered: {
            const from = page.base, text = R.serialize(page.model), steps = page.steps;
            const rules = R, kdl = Kdl, changed = I18n.tr("quy tắc này đã đổi ở nơi khác; đã nạp lại bản mới, hãy sửa lại");
            page.dirty = false;
            page.steps = [];
            page.base = text;
            NiriCfg.edit("rules", t => {
                if (t === from) return text;
                const m = rules.replay(rules.merge(rules.parse(t, kdl.parse)), steps);
                if (!m) throw changed;
                return rules.serialize(m);
            });
        }
    }

    SectionTitle { text: "Quy tắc cửa sổ" }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Quy tắc niri cho từng ứng dụng (mở nổi, kích thước, độ đục, viền…). Lưu vào ~/.config/niri/") + (NiriCfg.files["rules"] ?? "cfg/rules.kdl") + I18n.tr(" — có sao lưu, niri kiểm tra trước khi giữ.")
    }
    MissingCfg { file: "rules" }
    StyledText { visible: text !== ""; text: NiriCfg.said("rules"); size: "small"; color: NiriCfg.messageOk ? Theme.colors.m3primary : Theme.colors.m3error; Layout.fillWidth: true; wrapMode: Text.Wrap }

    Repeater {
        model: page.app === "" ? page.groups : []
        StyledRect {
            id: appRow
            required property var modelData
            readonly property var entry: page.entryOf(modelData.key)
            Layout.fillWidth: true
            implicitHeight: 58
            radius: Theme.rounding.normal
            color: Theme.colors.m3surfaceContainerHigh
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 14; anchors.rightMargin: 14
                spacing: 12
                Item {
                    implicitWidth: 34; implicitHeight: 34
                    IconImage { anchors.centerIn: parent; implicitSize: 34; visible: !!appRow.entry; source: Icons.path(appRow.entry?.icon ?? "", "application-x-executable") }
                    MaterialIcon { anchors.centerIn: parent; visible: !appRow.entry; icon: appRow.modelData.key === "*" ? "select_all" : "widgets"; color: Theme.colors.m3primary; font.pixelSize: 26 }
                }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText { text: page.nameOf(appRow.modelData.key); font.weight: Font.DemiBold }
                    StyledText { text: (appRow.modelData.key === "*" ? I18n.tr("áp dụng cho mọi cửa sổ (trừ phần loại trừ)") : appRow.modelData.key) + " · " + appRow.modelData.rules.length + I18n.tr(" quy tắc"); size: "small"; color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideRight; Layout.fillWidth: true }
                }
                MaterialIcon { icon: "chevron_right"; color: Theme.colors.m3onSurfaceVariant }
            }
            StateLayer { radius: appRow.radius; onActivated: page.app = appRow.modelData.key }
        }
    }
    AppPicker {
        visible: page.app === "" && page.loaded
        Layout.fillWidth: true
        Layout.topMargin: Theme.spacing.small
        exclude: page.groups.map(g => g.key)
        onPicked: id => { page.edit({ do: "app", id }); page.app = R.keyOf(id); }
    }

    RowLayout {
        visible: page.app !== ""
        Layout.fillWidth: true
        IconButton { icon: "arrow_back"; padding: 6; onClicked: page.app = "" }
        StyledText { Layout.fillWidth: true; text: page.nameOf(page.app); font.weight: Font.Bold; size: "larger" }
        Chip {
            text: I18n.tr("Thêm quy tắc"); icon: "add"
            onClicked: { const first = page.current ? page.model.rules[page.current.rules[0]] : null; page.edit({ do: "add", match: page.app === "*" || !first ? [] : [{ "app-id": first.match[0]["app-id"] }] }); }
        }
    }
    Repeater {
        model: page.current ? page.current.rules : []
        RuleCard {
            required property int modelData
            required property int index
            Layout.fillWidth: true
            ruleIndex: modelData
            number: index + 1
            rule: page.model.rules[modelData]
            onChangeProp: (k, v) => page.edit(v === undefined ? { do: "unset", i: modelData, key: k } : { do: "set", i: modelData, key: k, value: v })
            onChangeConds: (m, e) => page.edit({ do: "conds", i: modelData, match: m, exclude: e })
            onRemove: page.edit({ do: "remove", i: modelData })
        }
    }
}
