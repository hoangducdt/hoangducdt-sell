import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../lib/vpnextra.js" as V

ColumnLayout {
    id: root
    readonly property string mode: VpnExtra.managed ? VpnExtra.base.mode : VpnExtra.liveMode
    readonly property string server: VpnExtra.base.server ?? ""
    readonly property string url: VpnExtra.base.url ?? ""
    readonly property string ignore: VpnExtra.base.ignore ?? V.IGNORE_DEFAULT
    readonly property bool gnomeLike: String(Quickshell.env("XDG_CURRENT_DESKTOP") ?? "").split(":").includes("GNOME")
    property string bad: ""
    Layout.fillWidth: true
    spacing: Theme.spacing.small
    Component.onCompleted: VpnExtra.readMode()

    SettingRow {
        icon: "lan"; title: I18n.tr("Proxy hệ thống")
        description: VpnExtra.byVpn ? I18n.tr("Đang dùng proxy của VPN; thiết lập ở đây áp lại khi ngắt VPN")
            : root.gnomeLike ? I18n.tr("Dùng cho ứng dụng GTK, Firefox, Chrome / Brave. Terminal, game và phần lớn ứng dụng khác không đọc cài đặt này")
            : I18n.tr("Dùng cho ứng dụng GTK và Firefox. Chrome / Brave chỉ đọc khi XDG_CURRENT_DESKTOP có GNOME. Terminal, game và phần lớn ứng dụng khác không đọc cài đặt này")
        Segmented {
            options: [{ value: "none", label: I18n.tr("Tắt") }, { value: "manual", label: I18n.tr("Thủ công") }, { value: "auto", label: I18n.tr("Tự động (PAC)") }]
            value: root.mode
            onPicked: v => { root.bad = ""; VpnExtra.setBase({ mode: v }); }
        }
    }
    SettingRow {
        visible: VpnExtra.managed && root.mode === "manual"
        icon: "dns"; title: I18n.tr("Máy chủ proxy")
        description: root.bad === "server" ? I18n.tr("Chưa đúng dạng: máy:cổng hoặc socks5://máy:cổng")
            : root.server === "" ? I18n.tr("Chưa bật: nhập địa chỉ proxy") : I18n.tr("vd 10.0.0.1:3128 hoặc socks5://127.0.0.1:1080")
        TextBox {
            boxWidth: 260; text: root.server; placeholder: "10.0.0.1:3128"
            onCommitted: t => { root.bad = V.parseProxy(t) ? "" : "server"; if (!root.bad) VpnExtra.setBase({ server: t.trim() }); }
        }
    }
    SettingRow {
        visible: VpnExtra.managed && root.mode === "manual"
        icon: "block"; title: I18n.tr("Không qua proxy")
        description: root.bad === "ignore" ? I18n.tr("Mỗi mục là tên máy, *.tên-miền hoặc dải IP") : I18n.tr("Tên máy, *.tên-miền hoặc dải IP, cách nhau dấu phẩy")
        TextBox {
            boxWidth: 320; text: root.ignore
            onCommitted: t => { root.bad = V.ignoreOk(t) ? "" : "ignore"; if (!root.bad) VpnExtra.setBase({ ignore: t.trim() }); }
        }
    }
    SettingRow {
        visible: VpnExtra.managed && root.mode === "auto"
        icon: "link"; title: I18n.tr("Địa chỉ tệp PAC")
        description: root.bad === "url" ? I18n.tr("Cần dạng http://, https:// hoặc file://") : root.url === "" ? I18n.tr("Chưa bật: nhập địa chỉ tệp PAC") : ""
        TextBox {
            boxWidth: 380; text: root.url; placeholder: "http://…/proxy.pac"
            onCommitted: t => { root.bad = V.pacUrl(t) ? "" : "url"; if (!root.bad) VpnExtra.setBase({ url: t.trim() }); }
        }
    }
    StyledText {
        visible: VpnExtra.error !== ""; Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"
        text: VpnExtra.error; color: Theme.colors.m3error
    }
}
