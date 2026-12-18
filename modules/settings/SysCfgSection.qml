import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/syscfg.js" as S

// 6.157.11: the system language, the console keyboard, Secure Boot, system services (lib/syscfg.js, services/SysCfg.qml).
ColumnLayout {
    id: sec
    spacing: Theme.spacing.small
    onVisibleChanged: SysCfg.watching = visible
    Component.onDestruction: SysCfg.watching = false

    // (the languages' own names, as the shell's language picker shows them)
    function langName(loc: string): string { return (I18n.langs.find(l => loc.indexOf(l.id + "_") === 0) ?? { label: loc }).label; }

    SectionTitle { text: "Ngôn ngữ hệ thống" }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"
        color: SysCfg.error ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
        text: SysCfg.error || I18n.tr("Ngôn ngữ của ứng dụng và thông báo hệ thống, màn đăng nhập; áp dụng từ lần đăng nhập sau. Ngôn ngữ của shell chọn ở Cài đặt → Chung. Cần xác thực.")
    }
    SettingRow {
        icon: "translate"; title: I18n.tr("Ngôn ngữ hệ thống")
        description: I18n.tr("Đang dùng: %1").arg(SysCfg.status.lang || "—")
        Segmented {
            options: S.LANGS.map(l => ({ value: l, label: sec.langName(l) }))
            value: SysCfg.status.lang
            enabled: !SysCfg.busy
            onPicked: v => { if (SysCfg.generated.indexOf(v) >= 0) SysCfg.setLocale(v); else SysCfg.genLocale(v); }
        }
    }
    StyledText {
        visible: S.LANGS.some(l => SysCfg.generated.indexOf(l) < 0)
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Chưa tạo: %1 — chọn thì mở terminal chạy locale-gen (hỏi mật khẩu sudo), xong chọn lại.").arg(S.LANGS.filter(l => SysCfg.generated.indexOf(l) < 0).map(l => sec.langName(l)).join(", "))
    }
    SettingRow {
        icon: "keyboard"; title: I18n.tr("Bàn phím màn console")
        description: I18n.tr("Bố cục ở màn chữ (Ctrl+Alt+F2…) và lúc nhập mật khẩu mở khoá ổ; bàn phím trong phiên đặt ở Bàn phím & chuột")
        TextBox { id: km; boxWidth: 100; text: SysCfg.status.keymap; placeholder: "us" }
        Chip { text: I18n.tr("Đổi"); icon: "check"; enabled: !SysCfg.busy && km.text.trim() !== SysCfg.status.keymap && S.keymapArgv(km.text.trim()) !== null; onClicked: SysCfg.setKeymap(km.text.trim()) }
    }

    SectionTitle { text: I18n.tr("Secure Boot") }
    SettingRow {
        icon: SysCfg.sb.on ? "verified_user" : "gpp_maybe"; title: I18n.tr("Secure Boot")
        description: !SysCfg.sb.uefi ? I18n.tr("Máy không khởi động UEFI — không có Secure Boot")
            : !SysCfg.sb.known ? I18n.tr("Firmware không hỗ trợ Secure Boot")
            : (SysCfg.sb.on ? I18n.tr("Đang bật") : I18n.tr("Đang tắt")) + (SysCfg.sb.setup ? " · " + I18n.tr("firmware ở Setup Mode: nạp khoá riêng được (bộ cài, phần Secure Boot)") : "")
            + " · " + I18n.tr("bật / tắt trong firmware (BIOS)")
    }

    SectionTitle { text: "Dịch vụ hệ thống" }
    Repeater {
        model: S.SERVICES.filter(s => SysCfg.services[s.unit]?.loaded)
        SettingRow {
            required property var modelData
            readonly property var st: SysCfg.services[modelData.unit] ?? ({})
            icon: modelData.icon; title: I18n.tr(modelData.name)
            description: modelData.unit + " · " + (st.active ? I18n.tr("Đang chạy") : I18n.tr("Không chạy")) + (st.enabled ? "" : " · " + I18n.tr("không tự chạy khi khởi động"))
            StyledSwitch { checked: !!SysCfg.services[modelData.unit]?.enabled; enabled: !SysCfg.busy; onToggled: { SysCfg.setService(modelData.unit, checked); checked = Qt.binding(() => !!SysCfg.services[modelData.unit]?.enabled); } }
        }
    }
}
