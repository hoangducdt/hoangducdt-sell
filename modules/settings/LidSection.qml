import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components

// 6.157.7: what closing the lid does (lib/lid.js, services/Lid.qml) — laptops only; on battery, on power,
// with a screen plugged in (docked). Written by the root helper lid (pkexec), in force at once.
ColumnLayout {
    id: sec
    visible: Lid.laptop
    spacing: Theme.spacing.small
    onVisibleChanged: Lid.watching = visible
    Component.onDestruction: Lid.watching = false

    property string msg: ""
    readonly property var c: Lid.cur ?? { battery: "suspend", ac: "suspend", docked: "ignore", canHibernate: false }
    readonly property var actions: [{ value: "suspend", label: I18n.tr("Ngủ") }, { value: "hibernate", label: I18n.tr("Ngủ đông"), disabled: !c.canHibernate },
                                    { value: "lock", label: I18n.tr("Khoá") }, { value: "ignore", label: I18n.tr("Không làm gì") }]

    SectionTitle { text: "Gập nắp" }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"
        color: sec.msg || Lid.error || !Lid.helper ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
        text: sec.msg || Lid.error || (!Lid.helper ? I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh") + "\n" : "") + (sec.c.canHibernate ? I18n.tr("Áp dụng ngay (cần xác thực).") : I18n.tr("Áp dụng ngay (cần xác thực). Ngủ đông chưa dùng được: cần swap ≥ RAM và resume."))
    }
    SettingRow {
        icon: "battery_full"; title: I18n.tr("Khi chạy pin")
        Segmented { options: sec.actions; value: sec.c.battery; enabled: !Lid.busy && Lid.cur !== null; onPicked: v => sec.msg = Lid.set(v, sec.c.ac, sec.c.docked) }
    }
    SettingRow {
        icon: "power"; title: I18n.tr("Khi đang cắm sạc")
        Segmented { options: sec.actions; value: sec.c.ac; enabled: !Lid.busy && Lid.cur !== null; onPicked: v => sec.msg = Lid.set(sec.c.battery, v, sec.c.docked) }
    }
    SettingRow {
        icon: "dock"; title: I18n.tr("Khi cắm màn hình ngoài (dock)")
        Segmented {
            options: [{ value: "ignore", label: I18n.tr("Không làm gì") }, { value: "suspend", label: I18n.tr("Ngủ") }]
            value: sec.c.docked; enabled: !Lid.busy && Lid.cur !== null
            onPicked: v => sec.msg = Lid.set(sec.c.battery, sec.c.ac, v)
        }
    }
}
