import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../lib/firewall.js" as F

// 6.157.5: the firewall in Settings (lib/firewall.js, services/Firewall.qml) — its own tab, only when ufw
// is installed: on / off, the quick openings (LocalSend, KDE Connect, VNC, SSH — LAN only), the ports
// open (each one closed again), a port opened by hand. Every change asks the password once (pkexec).
ColumnLayout {
    id: sec
    spacing: Theme.spacing.small
    onVisibleChanged: Firewall.watching = visible
    Component.onDestruction: Firewall.watching = false

    property string msg: ""
    function go(op: string, specs: var): void { msg = Firewall.run(op, specs); }

    SectionTitle { text: "Tường lửa (ufw)" }
    SettingRow {
        icon: "shield"; title: I18n.tr("Tường lửa")
        description: sec.msg || Firewall.error || (Firewall.on ? I18n.tr("Đang bật: chặn mọi kết nối từ ngoài vào, trừ các cổng mở dưới đây")
                                                               : I18n.tr("Đang tắt: máy khác trong mạng kết nối được tới mọi dịch vụ đang chạy"))
        StyledSwitch { checked: Firewall.on; enabled: !Firewall.busy && Firewall.helper; onToggled: { sec.go(checked ? "enable" : "disable", null); checked = Qt.binding(() => Firewall.on); } }
    }
    StyledText {
        visible: !Firewall.helper
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
        text: I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh")
    }

    SectionTitle { text: "Mở nhanh (chỉ trong mạng LAN)" }
    Repeater {
        model: F.PRESETS
        SettingRow {
            id: presetRow
            required property var modelData
            readonly property bool open: F.presetOn(Firewall.rules, modelData)
            icon: modelData.icon; title: modelData.name
            description: modelData.specs.filter(s => s.endsWith("/" + F.LAN[0])).map(s => s.split("/").slice(0, 2).join(" ").toUpperCase()).join(" · ")
            StyledSwitch { checked: presetRow.open; enabled: !Firewall.busy && Firewall.helper; onToggled: { sec.go(checked ? "add" : "del", modelData.specs); checked = Qt.binding(() => presetRow.open); } }
        }
    }

    SectionTitle { text: "Cổng đang mở" }
    StyledText {
        visible: !Firewall.readable || Firewall.groups.length === 0
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: Firewall.readable ? I18n.tr("Chưa mở cổng nào.") : I18n.tr("Không đọc được danh sách luật (/etc/ufw/user.rules).")
    }
    Repeater {
        model: Firewall.groups
        SettingRow {
            required property var modelData
            icon: modelData.app ? "apps" : "lan"
            title: (modelData.app ? modelData.app : I18n.tr("Cổng %1").arg(modelData.port)) + " · " + modelData.protos.map(p => p === "any" ? "TCP + UDP" : p.toUpperCase()).join(", ")
            description: modelData.srcs.indexOf("any") >= 0 ? I18n.tr("Từ mọi nơi") : modelData.lan ? I18n.tr("Chỉ trong mạng LAN") : modelData.srcs.join(", ")
            IconButton { icon: "delete"; padding: 4; enabled: !Firewall.busy && Firewall.helper; onClicked: sec.go("del", modelData.specs) }
        }
    }
    SettingRow {
        icon: "add"; title: I18n.tr("Mở cổng")
        description: I18n.tr("Cổng 1–65535 (hoặc khoảng, vd 6000:6010)")
        TextBox { id: portBox; boxWidth: 110; placeholder: "8080" }
        Segmented { id: protoSeg; options: [{ value: "tcp", label: "TCP" }, { value: "udp", label: "UDP" }, { value: "both", label: I18n.tr("Cả hai") }]; value: "tcp"; onPicked: v => value = v }
        Segmented { id: scopeSeg; options: [{ value: "lan", label: I18n.tr("Mạng LAN") }, { value: "any", label: I18n.tr("Mọi nơi") }]; value: "lan"; onPicked: v => value = v }
        Chip {
            text: I18n.tr("Mở"); icon: "add"; selected: true
            enabled: !Firewall.busy && Firewall.helper && F.specsFor(portBox.text, protoSeg.value, scopeSeg.value) !== null
            onClicked: { sec.go("add", F.specsFor(portBox.text, protoSeg.value, scopeSeg.value)); if (sec.msg === "") portBox.text = ""; }
        }
    }
}
