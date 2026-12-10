import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/collapse.js" as Col

// Section heading in Settings (translated with I18n). A click folds the section: the items after it
// in the same layout, up to the next heading, are hidden by a Binding that hands their own
// `visible` (often a condition) back on unfold. Folded headings: settings.collapsedSections.
Item {
    id: root
    property string text: ""
    readonly property bool isSectionTitle: true
    readonly property bool collapsed: Col.has(Config.get("settings.collapsedSections", []), text)
    property var bound: []
    Layout.fillWidth: true
    Layout.topMargin: Theme.spacing.large
    implicitHeight: Math.max(t.implicitHeight, 28)

    function toggle(): void { Config.set("settings.collapsedSections", Col.toggle(Config.get("settings.collapsedSections", []), text)); }
    function expand(): void { if (collapsed) toggle(); }
    // siblings after this heading, up to the next one
    function members(): var {
        const kids = parent ? parent.children : [], out = [];
        let after = false;
        for (let i = 0; i < kids.length; i++) {
            const k = kids[i];
            if (k === root) { after = true; continue; }
            if (!after) continue;
            if (k.isSectionTitle) break;
            out.push(k);
        }
        return out;
    }
    function bind(): void {
        const list = bound.slice();
        for (const m of members()) {
            if (list.indexOf(m) >= 0) continue;
            hider.createObject(root, { target: m, when: Qt.binding(() => root.collapsed) });
            list.push(m);
        }
        bound = list;
    }
    onCollapsedChanged: if (collapsed) bind()
    Component.onCompleted: Qt.callLater(() => { if (root.collapsed) root.bind(); })
    // rows a Repeater adds while folded
    Connections { target: root.parent; function onChildrenChanged() { if (root.collapsed) Qt.callLater(root.bind); } }

    Component {
        id: hider
        Binding { property: "visible"; value: false; restoreMode: Binding.RestoreBindingOrValue }
    }

    RowLayout {
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        spacing: Theme.spacing.small
        StyledText {
            id: t
            Layout.fillWidth: true
            text: I18n.tr(root.text)
            size: "larger"
            font.weight: Font.Bold
            color: Theme.colors.m3primary
            wrapMode: Text.Wrap
        }
        MaterialIcon { icon: root.collapsed ? "chevron_right" : "expand_more"; font.pixelSize: Theme.fontSize.large; color: Theme.colors.m3primary }
    }
    StateLayer { anchors.fill: parent; radius: Theme.rounding.small; onActivated: root.toggle() }
}
