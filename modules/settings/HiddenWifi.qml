import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

ColumnLayout {
    id: root
    property bool open: false
    property bool bad: false
    Layout.fillWidth: true
    spacing: Theme.spacing.small
    function go(): void {
        bad = !Network.connectHidden(name.text.trim(), pass.text);
        trying = !bad;
    }
    property bool trying: false
    Connections {
        target: Network
        function onConnectingChanged() {
            if (!root.trying || Network.connecting !== "") return;
            root.trying = false;
            if (Network.lastError === "") { pass.text = ""; name.text = ""; root.open = false; }
        }
    }
    SettingRow {
        icon: "wifi_find"; title: I18n.tr("Mạng Wi-Fi ẩn")
        description: Network.connecting !== "" ? I18n.tr("Đang kết nối ") + Network.connecting + "…" : I18n.tr("Mạng không phát tên nên không hiện trong danh sách trên")
        Chip { text: root.open ? I18n.tr("Thôi") : I18n.tr("Nhập tên mạng"); icon: root.open ? "close" : "add"; enabled: Network.connecting === ""; onClicked: { root.open = !root.open; root.bad = false; pass.text = ""; if (root.open) name.field.forceActiveFocus(); } }
    }
    RowLayout {
        visible: root.open
        Layout.fillWidth: true
        Layout.leftMargin: Theme.padding.extraLarge
        spacing: Theme.spacing.small
        InputPill { id: name; Layout.fillWidth: true; implicitHeight: 40; fontSize: Theme.fontSize.normal; placeholder: I18n.tr("Tên mạng (SSID)"); error: root.bad; onTextChanged: root.bad = false; onAccepted: pass.field.forceActiveFocus() }
        InputPill { id: pass; Layout.fillWidth: true; implicitHeight: 40; fontSize: Theme.fontSize.normal; placeholder: I18n.tr("Mật khẩu (bỏ trống nếu mạng mở)"); field.echoMode: TextInput.Password; error: root.bad; onTextChanged: root.bad = false; onAccepted: root.go() }
        Chip { text: I18n.tr("Kết nối"); selected: true; onClicked: root.go() }
    }
    StyledText {
        visible: root.open && !root.bad && !root.trying && Network.lastError !== ""; Layout.fillWidth: true; Layout.leftMargin: Theme.padding.extraLarge; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
        text: Network.lastError
    }
    StyledText {
        visible: root.open && root.bad; Layout.fillWidth: true; Layout.leftMargin: Theme.padding.extraLarge; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
        text: I18n.tr("Tên mạng tối đa 32 byte, mật khẩu từ 8 đến 64 ký tự")
    }
}
