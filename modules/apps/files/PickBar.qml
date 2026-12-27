import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/filebrowser.js" as FB
import "../../../lib/filepick.js" as P

Item {
    id: root

    required property var pick
    required property string here
    required property var entries
    required property var picked
    property int filter: pick ? pick.filter : -1
    property string confirm: ""
    readonly property bool saving: pick !== null && pick.mode === "save"
    readonly property string target: saving ? (P.saveName(nameInput.text, FB.encode) !== "" ? here + "/" + P.saveName(nameInput.text, FB.encode) : "") : ""
    readonly property var paths: !pick ? [] : saving ? (target !== "" ? [target] : []) : pick.mode === "saveFiles" ? P.saveFilesTargets(P.chosen(pick, picked, here)[0] || "", pick.files) : P.chosen(pick, picked, here)
    readonly property bool ready: paths.length > 0 && (pick.mode !== "saveFiles" || P.chosen(pick, picked, here).length === 1)

    signal going(string path)
    signal accepted(string line)
    signal cancelled()
    signal filtering(var button)

    function focusName(): void { if (saving) { nameInput.forceActiveFocus(); const dot = nameInput.text.lastIndexOf("."); nameInput.select(0, dot > 0 ? dot : nameInput.text.length); } }
    function accept(): void {
        if (!pick) return;
        if (!saving && pick.mode === "open" && !pick.directory) {
            const dir = picked.length === 1 && picked[0].d ? picked[0] : null;
            if (dir) { going(dir.p); return; }
        }
        if (!ready) return;
        if (saving) {
            const c = P.clash(entries, target);
            if (c === "folder") { going(target); nameInput.text = ""; return; }
            if (c === "file" && confirm !== target) { confirm = target; return; }
        }
        accepted(P.answer(pick, paths, filter));
    }

    onHereChanged: confirm = ""
    onPickedChanged: if (saving && picked.length === 1 && !picked[0].d) nameInput.text = FB.shown(picked[0].n)
    Component.onCompleted: if (saving) { nameInput.text = pick.name; Qt.callLater(focusName); }

    implicitHeight: 52

    Row {
        anchors { left: parent.left; verticalCenter: parent.verticalCenter }
        spacing: Theme.spacing.small
        StyledText {
            visible: root.saving
            anchors.verticalCenter: parent.verticalCenter
            text: I18n.tr("Tên")
            color: Theme.colors.m3onSurfaceVariant
        }
        StyledRect {
            visible: root.saving
            width: Math.max(160, Math.min(420, root.width - actions.width - 80))
            height: 36
            radius: Theme.rounding.small
            color: Theme.colors.m3surfaceContainerHighest
            border.width: root.confirm !== "" || (nameInput.text !== "" && root.target === "") ? 2 : 1
            border.color: root.confirm !== "" || (nameInput.text !== "" && root.target === "") ? Theme.colors.m3error : Theme.colors.m3outline
            TextInput {
                id: nameInput
                anchors { fill: parent; leftMargin: Theme.padding.normal; rightMargin: Theme.padding.normal }
                verticalAlignment: TextInput.AlignVCenter
                color: Theme.colors.m3onSurface
                selectionColor: Theme.colors.m3primary
                selectedTextColor: Theme.colors.m3onPrimary
                font.family: Theme.fontFamily
                font.pixelSize: Theme.fontSize.normal
                clip: true
                selectByMouse: true
                onTextChanged: root.confirm = ""
                Keys.onReturnPressed: e => { if (!e.isAutoRepeat) root.accept(); }
                Keys.onEnterPressed: e => { if (!e.isAutoRepeat) root.accept(); }
                Keys.onEscapePressed: root.cancelled()
            }
        }
        StyledText {
            visible: !root.saving
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(implicitWidth, root.width - actions.width - 40)
            elide: Text.ElideMiddle
            marquee: false
            color: Theme.colors.m3onSurfaceVariant
            text: root.pick && root.pick.mode === "saveFiles" ? I18n.tr("%1 tệp sẽ được lưu vào thư mục đã chọn").arg(root.pick.files.length)
                : root.paths.length > 1 ? I18n.tr("%1 mục đã chọn").arg(root.paths.length)
                : root.paths.length === 1 ? FB.shown(root.paths[0].slice(root.paths[0].lastIndexOf("/") + 1)) || "/" : ""
        }
    }
    Row {
        id: actions
        anchors { right: parent.right; verticalCenter: parent.verticalCenter }
        spacing: Theme.spacing.small
        StyledText {
            visible: root.confirm !== ""
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(implicitWidth, Math.max(120, root.width - 560))
            text: I18n.tr("Đã có tệp này — bấm lần nữa để thay")
            elide: Text.ElideRight
            marquee: false
            size: "small"
            color: Theme.colors.m3error
        }
        Chip {
            visible: root.pick !== null && root.pick.filters.length > 1
            anchors.verticalCenter: parent.verticalCenter
            text: (root.pick && root.filter >= 0 ? root.pick.filters[root.filter].name : I18n.tr("Mọi tệp")) + " ▾"
            onClicked: root.filtering(this)
        }
        Chip { anchors.verticalCenter: parent.verticalCenter; text: I18n.tr("Huỷ"); onClicked: root.cancelled() }
        Chip {
            anchors.verticalCenter: parent.verticalCenter
            text: root.confirm !== "" ? I18n.tr("Thay") : root.pick ? (root.pick.label ? P.acceptLabel(root.pick) : I18n.tr(P.acceptLabel(root.pick))) : ""
            selected: true
            enabled: root.ready || (root.pick !== null && root.pick.mode === "open" && root.picked.length === 1 && root.picked[0].d)
            opacity: enabled ? 1 : 0.5
            onClicked: root.accept()
        }
    }
}
