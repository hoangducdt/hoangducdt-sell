import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/winrules.js" as R

// One niri window rule: its conditions, then every window-rule property (lib/winrules.js SCHEMA)
// grouped, each with a switch (set / not set) and a control for its value.
StyledRect {
    id: card
    property int ruleIndex: 0
    property int number: 1
    property var rule: ({ match: [], exclude: [], set: {}, extra: [], note: "" })
    signal changeProp(string key, var value)       // value undefined = remove
    signal changeConds(var match, var exclude)
    signal remove()

    readonly property var groups: R.SCHEMA.map(p => p.group).filter((g, i, a) => a.indexOf(g) === i)
    function condText(c: var): string { return Object.keys(c).map(k => k + " = " + c[k]).join(", "); }

    implicitHeight: col.implicitHeight + 28
    radius: Theme.rounding.large
    color: Theme.colors.m3surfaceContainer
    border.width: 1
    border.color: Theme.colors.m3outlineVariant

    ColumnLayout {
        id: col
        anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
        anchors.margins: 14
        spacing: 8

        RowLayout {
            Layout.fillWidth: true
            MaterialIcon { icon: "rule"; color: Theme.colors.m3primary }
            StyledText { Layout.fillWidth: true; text: I18n.tr("Quy tắc ") + card.number + (card.rule.note ? " — " + card.rule.note.split("\n")[0] : ""); font.weight: Font.DemiBold; elide: Text.ElideRight }
            IconButton { icon: "delete"; padding: 4; onClicked: card.remove() }
        }
        // conditions
        Repeater {
            model: card.rule.match
            StyledText { required property var modelData; text: I18n.tr("Khớp: ") + card.condText(modelData); size: "small"; color: Theme.colors.m3onSurfaceVariant; Layout.fillWidth: true; wrapMode: Text.WrapAnywhere }
        }
        Repeater {
            model: card.rule.exclude
            StyledText { required property var modelData; text: I18n.tr("Trừ: ") + card.condText(modelData); size: "small"; color: Theme.colors.m3onSurfaceVariant; Layout.fillWidth: true; wrapMode: Text.WrapAnywhere }
        }
        // a title condition (regex) on the first match, e.g. only the main window
        RowLayout {
            visible: card.rule.match.length > 0
            Layout.fillWidth: true
            StyledText { text: I18n.tr("Chỉ khi tiêu đề cửa sổ khớp mẫu"); size: "small"; Layout.fillWidth: true }
            TextBox {
                boxWidth: 260
                text: card.rule.match[0]?.title ?? ""
                placeholder: "^Settings$"
                onCommitted: t => {
                    const m = card.rule.match.map(x => Object.assign({}, x));
                    if (t.trim()) m[0].title = t.trim(); else delete m[0].title;
                    // an empty `match` would match every window: drop it
                    card.changeConds(m.filter(x => Object.keys(x).length > 0), card.rule.exclude);
                }
            }
        }
        StyledText { visible: card.rule.extra.length > 0; text: I18n.tr("Giữ nguyên: ") + card.rule.extra.join(" · "); size: "small"; color: Theme.colors.m3outline; Layout.fillWidth: true; wrapMode: Text.Wrap }

        // the properties, by group
        Repeater {
            model: card.groups
            ColumnLayout {
                id: grp
                required property string modelData
                Layout.fillWidth: true
                spacing: 4
                StyledText { text: I18n.tr(grp.modelData); size: "small"; font.weight: Font.Bold; color: Theme.colors.m3primary; Layout.topMargin: 6 }
                Repeater {
                    model: R.SCHEMA.filter(p => p.group === grp.modelData)
                    RuleProp {
                        required property var modelData
                        Layout.fillWidth: true
                        prop: modelData
                        value: card.rule.set[modelData.key]
                        onChanged: v => card.changeProp(modelData.key, v)
                    }
                }
            }
        }
    }
}
