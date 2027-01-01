import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/fileops.js" as O
import "../../../lib/filearchive.js" as A

Item {
    id: root
    FocusFence {}
    Keys.onEscapePressed: close()

    property var names: []
    property bool open: false
    property int count: 0
    property string ext: A.FORMATS[0].ext
    property int level: 5
    property bool encryptNames: false
    property int splitMB: 0
    readonly property var kind: A.format(ext)
    readonly property string typed: O.cleanName(nameField.text)
    readonly property string problem: typed === "" ? "empty" : O.nameProblem(typed + ext, names, "")
    readonly property var problemText: ({ empty: I18n.tr("Tên không được để trống"), slash: I18n.tr("Tên không được chứa / hay ký tự rỗng"), dot: I18n.tr("Tên này không dùng được"), long: I18n.tr("Tên quá dài"), exists: I18n.tr("Đã có mục cùng tên") })
    signal accepted(string name, string ext, string secret, var opts)
    signal closed()

    function ask(start: string, total: int, taken: var): void {
        names = taken;
        count = total;
        level = 5;
        encryptNames = false;
        splitMB = 0;
        nameField.text = A.freeName(start, ext, taken);
        secretField.text = "";
        secretField.peek = false;
        open = true;
        nameField.input.forceActiveFocus();
        nameField.input.selectAll();
    }
    function close(): void { open = false; secretField.text = ""; closed(); }
    function commit(): void {
        if (problem !== "") return;
        const name = typed, secret = kind.lock ? secretField.text : "";
        const opts = { level, encryptNames: kind.headerLock && encryptNames && secret !== "", splitMB: kind.split ? splitMB : 0 };
        close();
        accepted(name, ext, secret, opts);
    }

    visible: open
    anchors.fill: parent
    z: 50

    Rectangle { anchors.fill: parent; color: Theme.colors.m3scrim; opacity: 0.32 }
    MouseArea { anchors.fill: parent; onClicked: root.close() }
    StyledRect {
        anchors.centerIn: parent
        width: Math.min(480, parent.width - Theme.spacing.large * 2)
        height: body.implicitHeight + Theme.padding.large * 2
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainerHigh
        MouseArea { anchors.fill: parent }
        Column {
            id: body
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.large }
            spacing: Theme.spacing.normal
            StyledText { text: I18n.tr("Nén %1 mục").arg(root.count); size: "larger"; font.weight: Font.Medium }
            Row {
                width: parent.width
                spacing: Theme.spacing.small
                DialogField {
                    id: nameField
                    width: parent.width - tail.width - parent.spacing
                    bad: root.problem !== ""
                    onAccepted: root.commit()
                    onEscaped: root.close()
                }
                StyledText { id: tail; anchors.verticalCenter: parent.verticalCenter; text: root.ext; color: Theme.colors.m3onSurfaceVariant }
            }
            StyledText {
                width: parent.width
                visible: root.problem !== ""
                text: root.problemText[root.problem] || ""
                size: "small"
                color: Theme.colors.m3error
                wrapMode: Text.Wrap
                marquee: false
            }
            Flow {
                width: parent.width
                spacing: Theme.spacing.small
                Repeater {
                    model: A.FORMATS
                    Chip {
                        required property var modelData
                        text: modelData.label
                        selected: root.ext === modelData.ext
                        onClicked: root.ext = modelData.ext
                    }
                }
            }
            Flow {
                width: parent.width
                spacing: Theme.spacing.small
                Repeater {
                    model: A.LEVELS
                    Chip {
                        required property var modelData
                        text: I18n.tr(modelData.label)
                        selected: root.level === modelData.id
                        onClicked: root.level = modelData.id
                    }
                }
            }
            Flow {
                width: parent.width
                visible: root.kind.split
                spacing: Theme.spacing.small
                Repeater {
                    model: A.SPLITS
                    Chip {
                        required property var modelData
                        text: modelData.mb === 0 ? I18n.tr(modelData.label) : modelData.label
                        selected: root.splitMB === modelData.mb
                        onClicked: root.splitMB = modelData.mb
                    }
                }
            }
            DialogField {
                id: secretField
                width: parent.width
                visible: root.kind.lock
                hides: true
                hint: I18n.tr("Mật khẩu (để trống nếu không cần)")
                onAccepted: root.commit()
                onEscaped: root.close()
            }
            Chip {
                visible: root.kind.headerLock && secretField.text !== ""
                icon: root.encryptNames ? "lock" : "lock_open"
                text: I18n.tr("Mã hóa cả tên tệp bên trong")
                selected: root.encryptNames
                onClicked: root.encryptNames = !root.encryptNames
            }
            StyledText {
                width: parent.width
                visible: root.kind.lock && secretField.text !== "" && !root.encryptNames
                text: I18n.tr("Khoá bằng AES-256. Tên tệp trong gói vẫn xem được khi chưa có mật khẩu.")
                size: "small"
                color: Theme.colors.m3onSurfaceVariant
                wrapMode: Text.Wrap
                marquee: false
            }
            Row {
                anchors.right: parent.right
                spacing: Theme.spacing.small
                Chip { text: I18n.tr("Huỷ"); onClicked: root.close() }
                Chip { text: I18n.tr("Nén"); selected: true; onClicked: root.commit() }
            }
        }
    }
}
