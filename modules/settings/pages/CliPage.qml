import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/appcfg.js" as C
import "../../../lib/maintenance.js" as Mt
import "../../../lib/launcher.js" as L

// Config files of command-line tools (starship, fish, kitty), edited in place (backup + syntax
// check). Claude Code's own settings are on the Trợ lý AI page.
ColumnLayout {
    id: page
    spacing: Theme.spacing.small

    property var openSections: ({})
    function toggleSection(s: string): void { const o = Object.assign({}, openSections); o[s] = !o[s]; openSections = o; }

    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Sửa thẳng file cấu hình (symlink dotfiles được giữ nguyên). Mỗi lần lưu có sao lưu ở ~/.local/state/hoangducdt/cfg-backups và kiểm tra cú pháp trước; sai thì không lưu.")
    }
    StyledText {
        visible: AppCfg.message !== ""
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"
        text: AppCfg.message
        color: AppCfg.messageOk ? Theme.colors.m3primary : Theme.colors.m3error
    }

    // the sections as tabs (one shown at a time)
    SettingTabs {
        tabs: [{ label: "Starship", icon: "terminal" }, { label: "Fish", icon: "set_meal" }, { label: "Kitty", icon: "pets" }, { label: "GitHub", icon: "merge" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            // ── starship ──
            SectionTitle { text: "Starship · " + AppCfg.files.starship.replace(Paths.home, "~") }
            Repeater {
                model: C.toml.sections(AppCfg.text("starship"))
                ColumnLayout {
                    id: sec
                    required property string modelData
                    readonly property var keys: C.toml.entries(AppCfg.text("starship")).filter(e => e.section === modelData)
                    readonly property bool open: page.openSections["s:" + modelData] === true
                    Layout.fillWidth: true
                    spacing: 4
                    StyledRect {
                        Layout.fillWidth: true
                        implicitHeight: 38
                        radius: Theme.rounding.small
                        color: Theme.tint(Theme.colors.m3secondaryContainer)
                        RowLayout {
                            anchors.fill: parent; anchors.leftMargin: 8; anchors.rightMargin: 8
                            MaterialIcon { icon: sec.open ? "expand_more" : "chevron_right"; color: Theme.colors.m3onSecondaryContainer }
                            StyledText { Layout.fillWidth: true; text: sec.modelData === "" ? "(chung)" : "[" + sec.modelData + "]"; font.family: Theme.monoFamily; font.weight: Font.Bold; color: Theme.colors.m3onSecondaryContainer }
                            StyledText { text: sec.keys.length + I18n.tr(" khoá"); size: "small"; color: Theme.colors.m3onSecondaryContainer }
                        }
                        StateLayer { onActivated: page.toggleSection("s:" + sec.modelData) }
                    }
                    Repeater {
                        model: sec.open ? sec.keys : []
                        KeyRow {
                            required property var modelData
                            Layout.leftMargin: 18
                            name: modelData.key
                            value: modelData.end > modelData.line ? I18n.tr("(chuỗi nhiều dòng)") : modelData.value
                            editable: modelData.end === modelData.line
                            onEdited: v => { const l = modelData.line; AppCfg.edit("starship", t => C.toml.setValue(t, l, v)); }
                            onRemoved: { const l = modelData.line; AppCfg.edit("starship", t => C.toml.remove(t, l)); }
                        }
                    }
                    AddRow {
                        visible: sec.open
                        Layout.leftMargin: 18
                        hint: I18n.tr("khoá = giá trị TOML (vd: disabled = true)")
                        onAdded: (k, v) => AppCfg.edit("starship", t => C.toml.add(t, sec.modelData, k, v))
                    }
                }
            }
            AddRow {
                hint: I18n.tr("mục mới (vd: git_branch) + khoá đầu tiên")
                onAdded: (k, v) => { const p = k.split("."); if (p.length > 1) AppCfg.edit("starship", t => C.toml.add(t, p.slice(0, -1).join("."), p[p.length - 1], v)); }
            }
            StyledText { text: I18n.tr("Thêm mục mới: gõ \"mục.khoá\" ở ô khoá, vd git_branch.symbol"); size: "small"; color: Theme.colors.m3outline }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            // ── fish ──
            SectionTitle { text: "Fish · biến, abbr, alias" }
            Repeater {
                model: C.fish.entries(AppCfg.text("fish"))
                KeyRow {
                    required property var modelData
                    name: modelData.name
                    badge: modelData.kind
                    value: modelData.value
                    onEdited: v => { const l = modelData.line; AppCfg.edit("fish", t => C.fish.setValue(t, l, v)); }
                    onRemoved: { const l = modelData.line; AppCfg.edit("fish", t => C.fish.remove(t, l)); }
                }
            }
            RowLayout {
                Layout.fillWidth: true
                Segmented { id: fk; options: [{ value: "abbr", label: "abbr" }, { value: "alias", label: "alias" }, { value: "set", label: "set -gx" }]; value: "abbr"; onPicked: v => value = v }
                AddRow {
                    Layout.fillWidth: true
                    hint: I18n.tr("tên + lệnh/giá trị")
                    onAdded: (k, v) => AppCfg.edit("fish", t => C.fish.add(t, fk.value, k, v))
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            // ── kitty ──
            SectionTitle { text: "Kitty · kitty.conf" }
            Repeater {
                model: C.kitty.entries(AppCfg.text("kitty"))
                KeyRow {
                    required property var modelData
                    name: modelData.key
                    value: modelData.value
                    toggle: true
                    enabledOpt: modelData.enabled
                    onToggled: on => { const l = modelData.line; AppCfg.edit("kitty", t => C.kitty.setEnabled(t, l, on)); }
                    onEdited: v => { const l = modelData.line; AppCfg.edit("kitty", t => C.kitty.setValue(t, l, v)); }
                    onRemoved: { const l = modelData.line; AppCfg.edit("kitty", t => C.kitty.remove(t, l)); }
                }
            }
            AddRow {
                hint: I18n.tr("tuỳ chọn + giá trị (vd: cursor_blink_interval 0)")
                onAdded: (k, v) => AppCfg.edit("kitty", t => C.kitty.add(t, k, v))
            }
            StyledText { text: I18n.tr("kitty áp dụng khi mở cửa sổ mới (hoặc ctrl+shift+F5 để nạp lại)."); size: "small"; color: Theme.colors.m3outline }
        }
        // 6.149: the bar's GitHub chip (services/GitHub.qml, bar module "github")
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "GitHub" }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Chip trên bar (thêm mô-đun \"GitHub\" trong Cài đặt → Thanh trạng thái): số PR đang mở của bạn, đỏ khi check lỗi hoặc có cảnh báo code scanning, vàng khi check đang chạy. Dùng đăng nhập của GitHub CLI (gh), không lưu token.")
            }
            SettingRow {
                icon: GitHub.ready ? "check_circle" : "error"
                title: I18n.tr("GitHub CLI")
                // (GitHub checks gh only for the bar's chip: looked at here too, else "not installed" before any check)
                onVisibleChanged: if (visible) { GitHub.acquire(); GitHub.release(); }
                Component.onCompleted: if (visible) { GitHub.acquire(); GitHub.release(); }
                description: !GitHub.installed ? I18n.tr("Chưa cài GitHub CLI — bấm Cài (có thể hỏi mật khẩu)") : !GitHub.signedIn ? I18n.tr("Chưa đăng nhập — bấm Đăng nhập (mở trong terminal)") : I18n.tr("Đã đăng nhập")
                InstallChip { visible: !GitHub.installed; packages: ["github-cli"]; onInstalled: { GitHub.acquire(); GitHub.release(); } }
                Chip {
                    visible: GitHub.installed && !GitHub.signedIn
                    text: I18n.tr("Đăng nhập"); icon: "login"
                    onClicked: { ShellState.settingsOpen = false; Quickshell.execDetached(Mt.inTerminal(Config.terminal(), I18n.tr("Xong — Enter để đóng cửa sổ này."), ["gh", "auth", "login"], L.terminalArgv)); }
                }
                IconButton { icon: "refresh"; tooltip: I18n.tr("Kiểm tra lại"); onClicked: { GitHub.acquire(); GitHub.release(); } }
            }
            SettingRow {
                icon: "schedule"; title: I18n.tr("Hỏi GitHub mỗi"); description: I18n.tr("Chỉ khi chip đang hiện; mỗi lần: 1 truy vấn + 1 lần mỗi PR (tối đa 10)")
                CfgSlider { from: 2; to: 60; stepSize: 1; suffix: I18n.tr(" phút"); key: "github.minutes"; def: 5 }
            }
            SettingRow {
                icon: "notifications"; title: I18n.tr("Báo khi một PR chuyển đỏ")
                CfgSwitch { key: "github.notify"; def: true }
            }
        }
    }
}
