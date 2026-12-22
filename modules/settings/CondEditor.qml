import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/winrules.js" as R

ColumnLayout {
    id: root
    property var cond: ({})
    property string word: ""
    property bool lockApp: false
    property bool open: false
    property bool bad: false
    signal edited(var cond)
    signal removed()
    function setPattern(key: string, t: string): void {
        bad = !R.patternOk(t);
        if (!bad) edited(R.withCond(cond, key, t || undefined));
    }
    Layout.fillWidth: true
    spacing: 4

    RowLayout {
        Layout.fillWidth: true
        StyledText {
            Layout.fillWidth: true; wrapMode: Text.WrapAnywhere; size: "small"; color: Theme.colors.m3onSurfaceVariant
            text: root.word + (Object.keys(root.cond).length ? R.condParts(root.cond).map(p => p.label ? I18n.tr(p.label) + ": " + (p.value ? I18n.tr("Có") : I18n.tr("Không")) : p.key + " = " + p.value).join(", ") : I18n.tr("chưa có điều kiện"))
        }
        IconButton { icon: root.open ? "expand_less" : "tune"; padding: 4; tooltip: I18n.tr("Sửa điều kiện"); onClicked: root.open = !root.open }
        IconButton { visible: !root.lockApp; icon: "close"; padding: 4; tooltip: I18n.tr("Bỏ điều kiện này"); onClicked: root.removed() }
    }
    GridLayout {
        visible: root.open
        Layout.fillWidth: true
        Layout.leftMargin: Theme.padding.large
        columns: 2
        columnSpacing: Theme.spacing.normal
        rowSpacing: 4
        StyledText { visible: !root.lockApp; text: I18n.tr("Ứng dụng (app-id)"); size: "small" }
        TextBox { visible: !root.lockApp; Layout.fillWidth: true; boxWidth: 260; text: root.cond["app-id"] ?? ""; placeholder: "^firefox$"; onCommitted: t => root.setPattern("app-id", t.trim()) }
        StyledText { text: I18n.tr("Tiêu đề cửa sổ"); size: "small" }
        TextBox { Layout.fillWidth: true; boxWidth: 260; text: root.cond.title ?? ""; placeholder: "^Settings$"; onCommitted: t => root.setPattern("title", t.trim()) }
        StyledText { visible: root.bad; Layout.columnSpan: 2; Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error; text: I18n.tr("Mẫu (regex) chưa đúng, thường do thiếu dấu đóng ngoặc. Chưa lưu") }
        Repeater {
            model: root.open ? R.STATES.length * 2 : 0
            Loader {
                id: cell
                required property int index
                readonly property var st: R.STATES[Math.floor(index / 2)]
                Layout.fillWidth: index % 2 === 0
                sourceComponent: index % 2 === 0 ? nameC : pickC
                Component { id: nameC; StyledText { text: I18n.tr(cell.st.label); size: "small" } }
                Component {
                    id: pickC
                    Segmented {
                        options: [{ value: "", label: I18n.tr("Sao cũng được") }, { value: "yes", label: I18n.tr("Có") }, { value: "no", label: I18n.tr("Không") }]
                        value: root.cond[cell.st.key] === undefined ? "" : root.cond[cell.st.key] ? "yes" : "no"
                        onPicked: v => root.edited(R.withCond(root.cond, cell.st.key, v === "" ? undefined : v === "yes"))
                    }
                }
            }
        }
    }
}
