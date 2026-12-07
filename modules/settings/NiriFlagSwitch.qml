import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// Switch for a niri flag (tap, focus-follows-mouse, prefer-no-csd…) showing its real state: the
// user's own niri files count too. A flag their file turns on that sell can't override (niri has
// no `tap false`) asks before its lines are removed from that file (backed up, validated).
RowLayout {
    id: root
    required property string key            // config path under `niri.`, e.g. "input.touchpad.tap"
    readonly property var st: NiriConf.flag(key)
    readonly property var files: asking ? NiriConf.flagFiles(key) : []
    property bool asking: false
    spacing: Theme.spacing.small

    StyledText {
        visible: root.asking
        Layout.maximumWidth: 220
        wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: root.files.length ? I18n.tr("Đang bật trong ") + root.files.join(", ") + I18n.tr(". Gỡ dòng đó?")
                                : I18n.tr("Đang bật trong config niri gốc của bạn (ngoài cfg/): tắt ở đó.")
    }
    Chip { visible: root.asking && root.files.length > 0; text: I18n.tr("Gỡ"); icon: "delete"; onClicked: { NiriConf.stripUserFlag(root.key); root.asking = false; } }
    Chip { visible: root.asking; text: I18n.tr("Thôi"); icon: "close"; onClicked: root.asking = false }
    StyledSwitch {
        checked: root.st.on
        onToggled: {
            if (!checked && root.st.locked) root.asking = true;
            else { root.asking = false; NiriConf.set(root.key, checked); }
            checked = Qt.binding(() => root.st.on);        // shows the real state, not the click
        }
    }
}
