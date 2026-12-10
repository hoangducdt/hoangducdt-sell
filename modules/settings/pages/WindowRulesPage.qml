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

// niri window rules (the rules file of the niri config): the apps that have rules (icon + name),
// then one app's rules as rows — every niri window-rule property with its own switch and control.
// Written through scripts/niri-cfg-write.sh (backup, validated by niri before it is kept).
ColumnLayout {
    id: page

    property var model: ({ rules: [], other: "" })
    property string app: ""                       // the app being edited ("" = the list, "*" = every window)
    readonly property var groups: R.apps(model)
    readonly property var current: groups.find(g => g.key === app) ?? null

    function entryOf(id: string): var { return id === "*" ? null : DesktopEntries.heuristicLookup(id); }
    function nameOf(id: string): string {
        if (id === "*") return I18n.tr("Mọi cửa sổ");
        if (/steam_app/.test(id)) return I18n.tr("Game Steam (Proton)");
        return entryOf(id)?.name ?? id;
    }
    // the file as NiriCfg holds it (watched, re-read after a rejected save); edits are sent once
    // they rest, as a whole new text, through NiriCfg's queue (niri-cfg-write.sh: backup + validate)
    property bool loaded: false
    property bool dirty: false
    function reload(): void {
        if (NiriCfg.texts["rules"] === undefined) return;
        model = R.merge(R.parse(NiriCfg.text("rules"), Kdl.parse));
        loaded = true;
    }
    function edit(m: var): void { model = m; dirty = true; saveLater.restart(); }
    Connections { target: NiriCfg; function onTextsChanged() { if (!page.dirty && !NiriCfg.busy) page.reload(); } }

    spacing: Theme.spacing.small
    Component.onCompleted: reload()

    Timer {
        id: saveLater
        interval: 700
        onTriggered: { const t = R.serialize(page.model); page.dirty = false; NiriCfg.edit("rules", () => t); }
    }

    SectionTitle { text: "Quy tắc cửa sổ" }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Quy tắc niri cho từng ứng dụng (mở nổi, kích thước, độ đục, viền…). Lưu vào ~/.config/niri/") + (NiriCfg.files["rules"] ?? "cfg/rules.kdl") + I18n.tr(" — có sao lưu, niri kiểm tra trước khi giữ.")
    }
    StyledText { visible: NiriCfg.message !== ""; text: NiriCfg.message; size: "small"; color: NiriCfg.messageOk ? Theme.colors.m3primary : Theme.colors.m3error; Layout.fillWidth: true; wrapMode: Text.Wrap }

    // ── the apps ──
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
                    IconImage { anchors.centerIn: parent; implicitSize: 34; visible: !!appRow.entry; source: Quickshell.iconPath(appRow.entry?.icon ?? "", "application-x-executable") }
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
    // add an app: type an app-id, or pick one of the installed apps (filtered as you type)
    AppPicker {
        visible: page.app === "" && page.loaded
        Layout.fillWidth: true
        Layout.topMargin: Theme.spacing.small
        exclude: page.groups.map(g => g.key)
        onPicked: id => { page.edit(R.addApp(page.model, id)); page.app = R.keyOf(id); }
    }

    // ── one app's rules ──
    RowLayout {
        visible: page.app !== ""
        Layout.fillWidth: true
        IconButton { icon: "arrow_back"; padding: 6; onClicked: page.app = "" }
        StyledText { Layout.fillWidth: true; text: page.nameOf(page.app); font.weight: Font.Bold; size: "larger" }
        Chip {
            text: I18n.tr("Thêm quy tắc"); icon: "add"
            // the group's own app-id match (it may be a regex), not one rebuilt from the key
            onClicked: { const first = page.current ? page.model.rules[page.current.rules[0]] : null; page.edit(R.addRule(page.model, page.app === "*" || !first ? [] : [{ "app-id": first.match[0]["app-id"] }])); }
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
            onChangeProp: (k, v) => page.edit(v === undefined ? R.removeProp(page.model, modelData, k) : R.setProp(page.model, modelData, k, v))
            onChangeConds: (m, e) => page.edit(R.setConds(page.model, modelData, m, e))
            onRemove: page.edit(R.removeRule(page.model, modelData))
        }
    }
}
