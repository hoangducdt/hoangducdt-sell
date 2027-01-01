import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/filebrowser.js" as FB

Item {
    id: root

    required property var tabSet
    required property string home
    property alias query: search.text
    readonly property string here: FB.here(tabSet)
    readonly property var parts: FB.crumbs(here, home)
    signal going(string path, bool newTab)
    signal stepping(string how)
    signal finished()

    implicitHeight: 48

    function editAddress(): void {
        edit.text = parts.length && parts[0].kind === "home" ? "~" + parts.slice(1).map(p => "/" + p.name).join("") : FB.shown(here);
        edit.visible = true;
        edit.forceActiveFocus();
        edit.selectAll();
    }
    function findHere(): void { input.forceActiveFocus(); }
    readonly property string placeName: {
        const last = parts[parts.length - 1];
        return !last ? "" : last.kind === "home" ? I18n.tr("Thư mục nhà") : last.kind === "trash" ? I18n.tr("Thùng rác") : last.kind === "root" ? I18n.tr("Máy tính này") : last.name;
    }

    Row {
        id: buttons
        anchors { left: parent.left; leftMargin: Theme.spacing.small; verticalCenter: parent.verticalCenter }
        spacing: Theme.spacing.small
        IconButton { icon: "arrow_back"; tooltip: I18n.tr("Lùi"); disabled: !FB.canBack(root.tabSet); onClicked: root.stepping("back") }
        IconButton { icon: "arrow_forward"; tooltip: I18n.tr("Tiến"); disabled: !FB.canForward(root.tabSet); onClicked: root.stepping("forward") }
        IconButton { icon: "arrow_upward"; tooltip: I18n.tr("Lên thư mục cha"); disabled: root.here === "/" || root.here === FB.TRASH; onClicked: root.stepping("up") }
        IconButton { icon: "refresh"; tooltip: I18n.tr("Tải lại"); onClicked: root.stepping("reload") }
    }

    StyledRect {
        id: address
        anchors { left: buttons.right; right: search.left; margins: Theme.spacing.normal; verticalCenter: parent.verticalCenter }
        height: 36
        radius: Theme.rounding.small
        color: Theme.colors.m3surfaceContainerHighest
        MouseArea { anchors.fill: parent; cursorShape: Qt.IBeamCursor; onClicked: root.editAddress() }
        Flickable {
            id: crumbsBox
            visible: !edit.visible
            anchors { fill: parent; leftMargin: Theme.padding.normal; rightMargin: Theme.padding.normal }
            contentWidth: crumbRow.width
            clip: true
            interactive: contentWidth > width
            onContentWidthChanged: contentX = Math.max(0, contentWidth - width)
            Row {
                id: crumbRow
                height: crumbsBox.height
                spacing: 2
                SysIcon {
                    anchors.verticalCenter: parent.verticalCenter
                    size: 18
                    names: root.parts[0]?.kind === "home" ? ["user-home", "folder"] : root.here === FB.TRASH ? ["user-trash"] : ["drive-harddisk", "computer"]
                    fallback: root.parts[0]?.kind === "home" ? "home" : root.here === FB.TRASH ? "delete" : "computer"
                }
                Repeater {
                    model: root.parts
                    delegate: Row {
                        id: crumb
                        required property var modelData
                        required property int index
                        anchors.verticalCenter: parent?.verticalCenter
                        spacing: 2
                        MaterialIcon { anchors.verticalCenter: parent.verticalCenter; icon: "chevron_right"; font.pixelSize: 18; color: Theme.colors.m3onSurfaceVariant }
                        StyledRect {
                            anchors.verticalCenter: parent.verticalCenter
                            width: label.implicitWidth + Theme.padding.small * 2
                            height: 28
                            radius: Theme.rounding.small
                            color: "transparent"
                            StyledText {
                                id: label
                                anchors.centerIn: parent
                                text: crumb.modelData.kind === "home" ? I18n.tr("Thư mục nhà") : crumb.modelData.kind === "trash" ? I18n.tr("Thùng rác") : crumb.modelData.kind === "root" ? I18n.tr("Máy tính này") : crumb.modelData.name
                                marquee: false
                            }
                            StateLayer { acceptedButtons: Qt.LeftButton | Qt.MiddleButton; onActivated: m => m.button === Qt.MiddleButton ? root.going(crumb.modelData.path, true) : root.going(crumb.modelData.path, false) }
                        }
                    }
                }
                MaterialIcon { anchors.verticalCenter: parent.verticalCenter; icon: "chevron_right"; font.pixelSize: 18; color: Theme.colors.m3onSurfaceVariant }
            }
        }
        TextInput {
            id: edit
            visible: false
            anchors { fill: parent; leftMargin: Theme.padding.normal; rightMargin: Theme.padding.normal }
            verticalAlignment: TextInput.AlignVCenter
            color: Theme.colors.m3onSurface
            selectionColor: Theme.colors.m3primary
            selectedTextColor: Theme.colors.m3onPrimary
            font.family: Theme.fontFamily
            font.pixelSize: Theme.fontSize.normal
            clip: true
            onAccepted: {
                const t = text.trim(), p = t === FB.TRASH ? t : FB.encode(t === "~" ? Paths.home : t.indexOf("~/") === 0 ? Paths.home + t.slice(1) : t);
                visible = false;
                if (p) root.going(p.length > 1 && p !== FB.TRASH ? p.replace(/\/+$/, "") : p, false);
                root.finished();
            }
            onActiveFocusChanged: if (!activeFocus) visible = false
            Keys.onEscapePressed: { visible = false; root.finished(); }
        }
    }

    StyledRect {
        id: search
        property alias text: input.text
        anchors { right: parent.right; rightMargin: Theme.spacing.small; verticalCenter: parent.verticalCenter }
        width: Math.min(280, root.width * 0.3)
        height: 36
        radius: Theme.rounding.small
        color: Theme.colors.m3surfaceContainerHighest
        MaterialIcon { id: lens; anchors { left: parent.left; leftMargin: Theme.padding.normal; verticalCenter: parent.verticalCenter } icon: "search"; font.pixelSize: 18; color: Theme.colors.m3onSurfaceVariant }
        TextInput {
            id: input
            anchors { left: lens.right; right: clear.left; leftMargin: Theme.spacing.small; verticalCenter: parent.verticalCenter }
            color: Theme.colors.m3onSurface
            selectionColor: Theme.colors.m3primary
            selectedTextColor: Theme.colors.m3onPrimary
            font.family: Theme.fontFamily
            font.pixelSize: Theme.fontSize.normal
            clip: true
            Keys.onEscapePressed: text = ""
            StyledText {
                anchors.fill: parent
                visible: !input.text && !input.activeFocus
                text: I18n.tr("Tìm trong %1").arg(root.placeName)
                color: Theme.colors.m3onSurfaceVariant
                elide: Text.ElideRight
                marquee: false
            }
        }
        IconButton { id: clear; anchors { right: parent.right; rightMargin: 4; verticalCenter: parent.verticalCenter } visible: input.text !== ""; width: visible ? implicitWidth : 0; icon: "close"; iconSize: 16; tooltip: I18n.tr("Xoá"); onClicked: input.text = "" }
    }
}
