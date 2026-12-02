import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// Tabs inside a settings page: a row of chips, then one child shown at a time.
//   SettingTabs { tabs: ["Màn 1", "Màn 2"]; ColumnLayout { … } ColumnLayout { … } }
// `tabs` are Vietnamese labels (translated here) or { label, icon, visible } objects (a hidden tab
// keeps its index, so the children stay matched). Settings search
// opens the right tab itself (SettingsWindow.revealTarget walks up to `isSettingTabs`).
ColumnLayout {
    id: root

    readonly property bool isSettingTabs: true
    property var tabs: []
    property int current: 0
    default property alias pages: stack.data
    readonly property Item stackItem: stack
    function pageIndex(item: var): int { return stack.pages().indexOf(item); }

    Layout.fillWidth: true
    spacing: Theme.spacing.normal

    Flow {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        visible: root.tabs.length > 1
        Repeater {
            model: root.tabs
            Chip {
                required property var modelData
                required property int index
                text: I18n.tr(typeof modelData === "string" ? modelData : modelData.label)
                icon: typeof modelData === "string" ? "" : (modelData.icon ?? "")
                visible: typeof modelData === "string" || modelData.visible !== false   // (a hidden tab keeps its place)
                selected: root.current === index
                onClicked: { Sounds.play("tick"); root.current = index; }
            }
        }
    }
    ColumnLayout {
        id: stack
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        // the tab pages: the children, without a Repeater that makes them (it is a child too)
        function pages(): var { return Array.from(children).filter(c => !(c.delegate !== undefined && c.count !== undefined)); }
        // one child at a time
        function sync(): void {
            const p = pages();
            for (let i = 0; i < p.length; i++) p[i].visible = i === root.current;
        }
        onChildrenChanged: sync()
        Component.onCompleted: sync()
    }
    onCurrentChanged: stack.sync()
    onTabsChanged: if (current >= tabs.length) current = Math.max(0, tabs.length - 1)
}
