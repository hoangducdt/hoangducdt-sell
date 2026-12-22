import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/winrules.js" as R

StyledRect {
    id: card
    property int ruleIndex: 0
    property int number: 1
    property var rule: ({ match: [], exclude: [], set: {}, extra: [], note: "" })
    signal changeProp(string key, var value)
    signal changeConds(var match, var exclude)
    signal remove()

    readonly property var groups: R.SCHEMA.map(p => p.group).filter((g, i, a) => a.indexOf(g) === i)
    property string adding: ""
    function putCond(word: string, i: int, c: var): void {
        const next = R.putCond(card.rule, word, i, c);
        card.changeConds(next.match, next.exclude);
    }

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
        Repeater {
            model: card.rule.match.length
            CondEditor {
                required property int index
                cond: card.rule.match[index] ?? ({})
                word: I18n.tr("Khớp: ")
                lockApp: index === 0 && !!cond["app-id"]
                onEdited: c => card.putCond("match", index, c)
                onRemoved: card.putCond("match", index, null)
            }
        }
        Repeater {
            model: card.rule.exclude.length
            CondEditor {
                required property int index
                cond: card.rule.exclude[index] ?? ({})
                word: I18n.tr("Trừ: ")
                onEdited: c => card.putCond("exclude", index, c)
                onRemoved: card.putCond("exclude", index, null)
            }
        }
        CondEditor {
            visible: card.adding !== ""
            open: true
            cond: ({})
            word: card.adding === "exclude" ? I18n.tr("Trừ: ") : I18n.tr("Khớp: ")
            onEdited: c => { const w = card.adding; if (Object.keys(c).length) { card.adding = ""; card.putCond(w, -1, c); } }
            onRemoved: card.adding = ""
        }
        RowLayout {
            visible: card.adding === ""
            spacing: 6
            Chip { visible: card.rule.match.length === 0; text: I18n.tr("Chỉ khi…"); icon: "filter_alt"; onClicked: card.adding = "match" }
            Chip { text: I18n.tr("Trừ khi…"); icon: "filter_alt_off"; onClicked: card.adding = "exclude" }
        }
        StyledText { visible: card.rule.extra.length > 0; text: I18n.tr("Giữ nguyên: ") + card.rule.extra.join(" · "); size: "small"; color: Theme.colors.m3outline; Layout.fillWidth: true; wrapMode: Text.Wrap }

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
