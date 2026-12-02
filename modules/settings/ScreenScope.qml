import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/screencfg.js" as SC

// Which settings a bar/dock page edits: the common ones (every screen) or one screen's own
// (lib/screencfg.js). Shown only with more than one screen. The page reads and writes through
// get()/put(); a control for a key that is only common sets `enabled: scope.editable(key)`.
ColumnLayout {
    id: root

    property string section: "bar"           // bar | dock
    property string scope: ""                // "" = common, else a screen name
    readonly property bool scoped: scope !== ""
    readonly property var overrides: scoped ? Config.screenOverrides(section, scope) : []
    // screens the bar/dock is on (section.screens; [] = all)
    readonly property var onScreens: Config.get(section + ".screens", [])

    function get(key: string, fallback: var): var { return Config.forScreen(section, scope, key, fallback); }
    function put(key: string, value: var): void { Config.setForScreen(section, scope, key, value); }
    function editable(key: string): bool { return !scoped || SC.perScreen(section, key); }
    readonly property bool enabledAll: Config.get(section + ".enabled", true)
    function shownOn(name: string): bool { return SC.isShownOn(onScreens, name, enabledAll); }
    function setShownOn(name: string, on: bool): void {
        const r = SC.showOn(onScreens, Quickshell.screens.map(s => s.name), name, on, enabledAll);
        Config.set(section + ".screens", r.screens);
        if (r.enabled !== enabledAll) Config.set(section + ".enabled", r.enabled);
    }
    // the picked screen was unplugged: back to the common settings
    onScopeChanged: if (scoped && !Quickshell.screens.some(s => s.name === scope)) scope = ""

    visible: Quickshell.screens.length > 1
    Layout.fillWidth: true
    spacing: Theme.spacing.small

    StyledText { text: I18n.tr("Áp dụng cho"); font.weight: Font.DemiBold }
    Flow {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Chip { text: I18n.tr("Mọi màn hình (chung)"); icon: "select_all"; selected: !root.scoped; onClicked: root.scope = "" }
        Repeater {
            model: Quickshell.screens
            Chip {
                required property var modelData
                readonly property int own: Config.screenOverrides(root.section, modelData.name).length
                text: modelData.name + " · " + (modelData.model || "") + (own > 0 ? " · " + own + I18n.tr(" riêng") : "")
                icon: own > 0 ? "tune" : "desktop_windows"
                selected: root.scope === modelData.name
                onClicked: root.scope = modelData.name
            }
        }
    }
    StyledText {
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        size: "small"
        color: Theme.colors.m3onSurfaceVariant
        text: root.scoped
            ? I18n.tr("Đang chỉnh riêng cho màn này: thay đổi chỉ áp ở đây, các mục còn lại theo cài đặt chung. Mục mờ (vị trí, độ dày…) chỉ chỉnh chung.")
            : I18n.tr("Đang chỉnh cài đặt chung: áp cho mọi màn, trừ những gì một màn đã đặt riêng.")
    }
    RowLayout {
        visible: root.scoped
        spacing: Theme.spacing.small
        Chip {
            text: root.section === "dock" ? I18n.tr("Hiện dock trên màn này") : I18n.tr("Hiện bar trên màn này")
            icon: root.shownOn(root.scope) ? "check_box" : "check_box_outline_blank"
            selected: root.shownOn(root.scope)
            onClicked: root.setShownOn(root.scope, !root.shownOn(root.scope))
        }
        Chip {
            visible: root.overrides.length > 0
            text: I18n.tr("Dùng lại cài đặt chung")
            icon: "restart_alt"
            onClicked: Config.clearScreen(root.section, root.scope)
        }
    }
}
