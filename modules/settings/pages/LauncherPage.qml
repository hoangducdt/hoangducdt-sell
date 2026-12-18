import QtQuick
import QtQuick.Layouts
import QtQuick.Controls
import Quickshell
import Quickshell.Widgets
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/launcher.js" as L
import "../../../lib/clipboard.js" as C
import "../../../lib/snippets.js" as Sn
import "../../../lib/scriptprov.js" as Sp

ColumnLayout {
    id: page
    spacing: Theme.spacing.small

    // 6.66.1: script providers as saved (an entry with a problem is kept, shown with it), and the usable ones
    readonly property var builtinPrefixes: L.builtinPrefixes()
    readonly property var scriptList: { const l = Config.get("launcher.scriptProviders", []); return Array.isArray(l) ? l : []; }
    readonly property var scriptProvs: Sp.normalise(scriptList, builtinPrefixes)
    function editScript(i: int, key: string, v: string): void {
        if ((scriptList[i]?.[key] ?? "") === v) return;
        Config.set("launcher.scriptProviders", scriptList.map((e, j) => j === i ? Object.assign({}, e, { [key]: v }) : e));
    }
    function freePrefix(): string {
        const used = builtinPrefixes.concat(scriptList.map(e => e?.prefix));
        return Array.from("$^|,.<[{-_").find(c => used.indexOf(c) < 0) ?? "";
    }

    // the sections as tabs (6.158: one shown at a time, not one long page)
    SettingTabs {
        tabs: [{ label: I18n.tr("Chung"), icon: "apps" }, { label: I18n.tr("Clipboard"), icon: "content_paste" }, { label: I18n.tr("Đoạn mẫu"), icon: "short_text" }, { label: I18n.tr("Nguồn tìm kiếm"), icon: "search" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Trình mở ứng dụng" }
            SettingRow {
                icon: "vertical_align_bottom"; title: I18n.tr("Vị trí"); description: I18n.tr("Trượt ra từ mép trên hoặc mép dưới màn hình")
                Segmented { options: [{ value: "top", label: I18n.tr("Trên") }, { value: "bottom", label: I18n.tr("Dưới") }]; value: Config.get("launcher.position", "bottom"); onPicked: v => Config.set("launcher.position", v) }
            }
            SettingRow {
                icon: "width"; title: I18n.tr("Độ rộng")
                CfgSlider { from: 480; to: 1100; stepSize: 10; suffix: " px"; key: "launcher.width"; def: 680 }
            }
            SettingRow {
                icon: "grid_view"; title: I18n.tr("Dạng hiển thị"); description: I18n.tr("Cũng đổi được bằng nút ở góc phải launcher")
                Segmented { options: [{ value: false, label: I18n.tr("Danh sách") }, { value: true, label: I18n.tr("Lưới icon") }]; value: Config.get("launcher.grid", false); onPicked: v => Config.set("launcher.grid", v) }
            }
            SettingRow {
                icon: "jump_to_element"; title: I18n.tr("Mở app đang chạy thì nhảy tới cửa sổ")
                description: I18n.tr("Mở lại thì qua cửa sổ kế tiếp của app; Ctrl+Enter luôn mở cửa sổ mới")
                CfgSwitch { key: "launcher.focusRunning"; def: true }
            }
            SettingRow {
                icon: "preview"; title: I18n.tr("Xem trước tệp")
                description: I18n.tr("Ảnh, trang đầu PDF hoặc vài dòng đầu của tệp đang chọn ở @ (tìm tệp) và * (tệp gần đây)")
                CfgSwitch { key: "launcher.filePreview"; def: true }
            }
            SettingRow {
                icon: "history"; title: I18n.tr("Nhớ lệnh đã chạy")
                description: I18n.tr("Lệnh gõ sau $ trong launcher; tắt thì xoá lịch sử. Lệnh có thêm một dấu cách đầu không bao giờ được lưu")
                CfgSwitch { key: "launcher.runHistory"; def: true }
            }
            SettingRow {
                icon: "tab"; title: I18n.tr("Mở ở tab"); description: I18n.tr("Tab hiện khi ô tìm kiếm trống (Tab / Shift+Tab để chuyển)")
                Segmented {
                    options: [{ value: "all", label: I18n.tr("Tất cả") }, { value: "recent", label: I18n.tr("Gần đây") }, { value: "pinned", label: I18n.tr("Đã ghim") }, { value: "categories", label: I18n.tr("Danh mục") }]
                    value: Config.get("launcher.defaultView", "all"); onPicked: v => Config.set("launcher.defaultView", v)
                }
            }

            StyledText { text: I18n.tr("Tìm trên web (tiền tố ?)"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            Flow {
                Layout.fillWidth: true
                spacing: 6
                Repeater {
                    model: L.ENGINES
                    Chip {
                        required property var modelData
                        text: modelData.label
                        icon: "travel_explore"
                        selected: Config.get("launcher.webEngine", "google") === modelData.id
                        onClicked: Config.set("launcher.webEngine", modelData.id)
                    }
                }
            }

            SectionTitle { text: "Ứng dụng đã ghim" }
            StyledText {
                visible: Apps.pinned.length === 0
                text: I18n.tr("Chưa có. Chuột phải vào một ứng dụng trong launcher (hoặc Shift+Enter) → Ghim vào launcher.")
                color: Theme.colors.m3onSurfaceVariant
                size: "small"
                wrapMode: Text.Wrap
                Layout.fillWidth: true
            }
            Repeater {
                model: Apps.pinnedApps()
                SettingRow {
                    id: pr
                    required property var modelData
                    required property int index
                    title: modelData.name
                    description: modelData.id
                    IconImage { implicitSize: 28; source: Icons.path(pr.modelData.icon ?? "", "application-x-executable") }
                    IconButton { icon: "arrow_upward"; padding: 4; enabled: pr.index > 0
                        // swap by id: Apps.pinned may hold ids of uninstalled apps that aren't listed here
                        onClicked: {
                            const vis = Apps.pinnedApps(), l = Apps.pinned.slice();
                            const a = l.indexOf(pr.modelData.id), b = l.indexOf(vis[pr.index - 1]?.id);
                            if (a < 0 || b < 0) return;
                            [l[a], l[b]] = [l[b], l[a]];
                            Config.set("launcher.pinned", l);
                        } }
                    IconButton { icon: "close"; padding: 4; onClicked: Apps.togglePin(pr.modelData.id) }
                }
            }

            // 6.4 private mode: the watchers stop, nothing copied meanwhile is stored (services/Clipboard.qml)
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Lịch sử clipboard" }
            SettingRow {
                icon: "content_paste_off"; title: I18n.tr("Tạm dừng ghi lịch sử"); description: I18n.tr("Chế độ riêng tư: thứ chép lúc dừng không được lưu")
                CfgSwitch { key: "clipboard.paused"; def: false }
            }
            SettingRow {
                icon: "password"; title: I18n.tr("Không ghi khi app này đang focus")
                description: I18n.tr("Chọn ứng dụng bên dưới hoặc gõ mẫu * ? rồi Enter; mặc định: trình quản lý mật khẩu") + (Clipboard.skipping ? " · " + I18n.tr("đang bỏ qua") : "")
            }
            AppListPicker {
                Layout.fillWidth: true
                Layout.leftMargin: Theme.padding.extraLarge
                title: ""
                items: Config.get("clipboard.excludeApps", [])
                onAdded: id => {
                    const cur = Config.get("clipboard.excludeApps", []);
                    if (cur.indexOf(id) < 0) Config.set("clipboard.excludeApps", cur.concat([id]));
                }
                onRemoved: id => Config.set("clipboard.excludeApps", Config.get("clipboard.excludeApps", []).filter(x => x !== id))
            }
            // 6.88: history size (cliphist -max-items), keep the clipboard when the app that copied closes,
            // a second key before deleting in the launcher (services/Clipboard.qml, lib/clipboard.js)
            SettingRow {
                icon: "format_list_numbered"; title: I18n.tr("Số mục lịch sử tối đa")
                description: I18n.tr("Mục cũ nhất bị bỏ khi vượt; áp dụng từ lần chép kế tiếp")
                Segmented {
                    options: [{ value: 0, label: I18n.tr("Mặc định (750)") }, { value: 100, label: "100" }, { value: 250, label: "250" }, { value: 1000, label: "1000" }, { value: 2500, label: "2500" }]
                    value: Clipboard.maxItems
                    onPicked: v => Config.set("clipboard.maxItems", v)
                }
            }
            SettingRow {
                icon: "content_paste_go"; title: I18n.tr("Giữ nội dung khi app nguồn đóng")
                description: I18n.tr("Wayland xoá clipboard khi app đã chép thoát; bật thì chép lại mục mới nhất của lịch sử (không bao giờ mục bí mật)")
                CfgSwitch { key: "clipboard.keepOnClose"; def: false }
            }
            SettingRow {
                icon: "delete_forever"; title: I18n.tr("Xác nhận trước khi xoá")
                description: I18n.tr("Trong launcher: nhấn Delete (hoặc Enter ở lệnh xoá lịch sử) hai lần")
                CfgSwitch { key: "clipboard.confirmDelete"; def: false }
            }
            // 6.133: the history on disk only encrypted (services/ClipCrypt.qml, lib/clipcrypt.js)
            SettingRow {
                icon: "enhanced_encryption"; title: I18n.tr("Mã hoá lịch sử khi lưu đĩa")
                description: ClipCrypt.on && ClipCrypt.error !== "" ? I18n.tr(ClipCrypt.error)
                    : ClipCrypt.on && !ClipCrypt.ready ? I18n.tr("Đang mở lịch sử đã mã hoá…")
                    : I18n.tr("Lịch sử chỉ nằm trong RAM khi đang dùng; trên đĩa là tệp mã hoá (gpg), khoá giữ trong keyring (Secret Service). Lưu mỗi 10 phút, khi khoá màn và trước khi ngủ")
                RowLayout {
                    spacing: Theme.spacing.small
                    Chip {
                        visible: ClipCrypt.on && ClipCrypt.errorCode === 4
                        text: I18n.tr("Bỏ lịch sử đã lưu"); icon: "delete"
                        onClicked: ClipCrypt.discard()
                    }
                    CfgSwitch { key: "clipboard.encrypt"; def: false }
                }
            }
            // 6.40: tidy, export / import (services/Clipboard.qml, lib/cliptidy.js); pins are never wiped
            SettingRow {
                icon: "restart_alt"; title: I18n.tr("Xoá lịch sử mỗi lần đăng nhập"); description: I18n.tr("Mục đã ghim giữ nguyên; nạp lại shell không xoá")
                CfgSwitch { key: "clipboard.clearOnStart"; def: false }
            }
            SettingRow {
                icon: "auto_delete"; title: I18n.tr("Tự xoá lịch sử định kỳ")
                Segmented {
                    options: [{ value: 0, label: I18n.tr("Không") }, { value: 1, label: I18n.tr("1 giờ") }, { value: 6, label: I18n.tr("6 giờ") }, { value: 24, label: I18n.tr("1 ngày") }, { value: 168, label: I18n.tr("1 tuần") }]
                    value: Clipboard.clearEveryHours
                    onPicked: v => Config.set("clipboard.clearEveryHours", v)
                }
            }
            SettingRow {
                icon: "import_export"; title: I18n.tr("Xuất / nhập lịch sử")
                description: I18n.tr("Chỉ các mục chữ (bỏ ảnh), tệp chỉ bạn đọc được — trong đó có thể có mật khẩu đã chép")
                Chip {
                    text: I18n.tr("Xuất"); icon: "upload"
                    enabled: Clipboard.available && !FilePicker.busy
                    onClicked: FilePicker.pick({ folder: true, start: Paths.home }, p => Clipboard.exportTo(p))
                }
                Chip {
                    text: I18n.tr("Nhập"); icon: "download"
                    enabled: Clipboard.available && !FilePicker.busy
                    onClicked: FilePicker.pick({ start: Paths.home, filters: [I18n.tr("Lịch sử clipboard") + " | clipboard-*.txt", I18n.tr("Mọi tệp") + " | *"] }, p => Clipboard.importFrom(p))
                }
            }

            // 6.65: snippets (config snippets, lib/snippets.js, services/Snippets.qml) — launcher & or IPC copies one
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Đoạn văn mẫu" }
            SettingRow {
                icon: "text_snippet"; title: I18n.tr("Thêm và sửa đoạn mẫu")
                description: I18n.tr("Gõ & trong launcher, Enter để chép vào clipboard; phím tắt: qs ipc call snippets copy <khoá>. Trong nội dung: {date} {time} {datetime} {date:yyyy-MM-dd} {clipboard}; {{ }} = dấu ngoặc")
                Chip {
                    text: I18n.tr("Thêm đoạn"); icon: "add"
                    enabled: Snippets.list.length < Sn.MAX
                    onClicked: Snippets.put(Snippets.list.concat([{ key: Sn.newKey(Snippets.list), label: "", text: I18n.tr("Ngày {date}") }]))
                }
            }
            // (a model of the count, each row reading its entry: saving one field gives a new list, and a model
            // of the list itself rebuilt every row — the field clicked next was gone before it was typed in)
            Repeater {
                model: Snippets.list.length
                StyledRect {
                    id: snip
                    required property int index
                    readonly property var modelData: Snippets.list[index] ?? ({ key: "", label: "", text: "" })
                    Layout.fillWidth: true
                    Layout.leftMargin: Theme.padding.large * 2
                    implicitHeight: snipCol.implicitHeight + Theme.padding.normal * 2
                    radius: Theme.rounding.normal
                    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                    // one field changed → the whole list written again (an emptied key or text drops the entry)
                    function put(key: string, v: string): void {
                        if ((snip.modelData[key] ?? "") === v) return;
                        Snippets.put(Snippets.list.map((e, i) => i === snip.index ? Object.assign({}, e, { [key]: v }) : e));
                    }
                    ColumnLayout {
                        id: snipCol
                        anchors.fill: parent
                        anchors.margins: Theme.padding.normal
                        spacing: Theme.spacing.small
                        RowLayout {
                            Layout.fillWidth: true
                            spacing: Theme.spacing.small
                            StyledText { text: "&"; color: Theme.colors.m3primary; font.weight: Font.Bold }
                            InputPill {
                                id: snipKey
                                implicitWidth: 140; implicitHeight: 36; fontSize: Theme.fontSize.normal
                                placeholder: I18n.tr("Khoá")
                                text: snip.modelData.key
                            }
                            Connections { target: snipKey.field; function onEditingFinished(): void { snip.put("key", snipKey.text); } }
                            InputPill {
                                id: snipLabel
                                Layout.fillWidth: true
                                implicitHeight: 36; fontSize: Theme.fontSize.normal
                                placeholder: I18n.tr("Tên (tuỳ chọn)")
                                text: snip.modelData.label
                            }
                            Connections { target: snipLabel.field; function onEditingFinished(): void { snip.put("label", snipLabel.text); } }
                            IconButton {
                                icon: "content_copy"; padding: 4
                                onClicked: Snippets.copy(snip.modelData)
                            }
                            IconButton {
                                icon: "delete"; padding: 4
                                onClicked: Snippets.put(Snippets.list.filter((e, i) => i !== snip.index))
                            }
                        }
                        TextArea {
                            id: snipText
                            Keys.onPressed: e => EmacsKeys.handle(snipText, e, [], false)   // 6.106
                            Layout.fillWidth: true
                            Layout.minimumHeight: 60
                            wrapMode: TextEdit.Wrap
                            text: snip.modelData.text
                            color: Theme.colors.m3onSurface
                            selectionColor: Theme.colors.m3primary
                            font.family: Theme.fontFamily
                            font.pixelSize: Theme.fontSize.normal
                            placeholderText: I18n.tr("Nội dung")
                            placeholderTextColor: Theme.colors.m3outline
                            background: StyledRect { radius: Theme.rounding.small; color: Theme.tint(Theme.colors.m3surfaceContainerHighest) }
                            onEditingFinished: snip.put("text", snipText.text)
                        }
                    }
                }
            }

            // 6.66: turn a provider off (its prefix becomes plain text) and order the "/" list (lib/launcher.js providerList)
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Nguồn tìm kiếm (tiền tố)" }
            StyledText {
                text: I18n.tr("Gõ / trong launcher để xem các nguồn theo thứ tự này. Nguồn đã tắt: tiền tố thành chữ thường khi gõ; phím tắt mở thẳng nguồn đó vẫn dùng được.")
                color: Theme.colors.m3onSurfaceVariant
                size: "small"
                wrapMode: Text.Wrap
                Layout.fillWidth: true
            }
            Repeater {
                model: L.providerList(Config.get("launcher.providerOrder", []), Config.get("launcher.providersOff", []), page.scriptProvs)
                SettingRow {
                    id: prov
                    required property var modelData
                    required property int index
                    icon: modelData.icon
                    title: modelData.prefix + "   " + (modelData.mode.startsWith("script:") ? modelData.label : I18n.tr(modelData.label))
                    description: modelData.mode === "apps" ? I18n.tr("Tắt: không tính phép tính trong ô tìm kiếm") : modelData.mode === "web" ? I18n.tr("Tắt: cũng bỏ dòng “Tìm trên web” khi không có kết quả") : ""
                    IconButton { icon: "arrow_upward"; padding: 4; enabled: prov.index > 0
                        onClicked: Config.set("launcher.providerOrder", L.moveProvider(Config.get("launcher.providerOrder", []), prov.modelData.mode, -1, page.scriptProvs)) }
                    IconButton { icon: "arrow_downward"; padding: 4; enabled: prov.index < L.PROVIDERS.length + page.scriptProvs.length - 1
                        onClicked: Config.set("launcher.providerOrder", L.moveProvider(Config.get("launcher.providerOrder", []), prov.modelData.mode, 1, page.scriptProvs)) }
                    StyledSwitch {
                        checked: prov.modelData.on
                        onToggled: Config.set("launcher.providersOff", L.toggleProvider(Config.get("launcher.providersOff", []), prov.modelData.mode, page.scriptProvs))
                    }
                }
            }
            Chip {
                text: I18n.tr("Thứ tự mặc định, bật tất cả"); icon: "restart_alt"
                enabled: Config.get("launcher.providerOrder", []).length > 0 || Config.get("launcher.providersOff", []).length > 0
                onClicked: { Config.set("launcher.providerOrder", []); Config.set("launcher.providersOff", []); }
            }

            // 6.66.1: providers the user's scripts add (lib/scriptprov.js; services/ScriptSearch.qml runs them)
            SectionTitle { text: "Nguồn do script thêm" }
            SettingRow {
                icon: "extension"; title: I18n.tr("Thêm nguồn tìm kiếm bằng lệnh")
                description: I18n.tr("Gõ tiền tố rồi từ khoá: lệnh tìm chạy với từ khoá ở $1, mỗi dòng in ra là một kết quả (tiêu đề ⇥ mô tả ⇥ giá trị ⇥ icon, chỉ tiêu đề là bắt buộc). Enter chạy lệnh khi chọn với giá trị ở $1; để trống thì chép giá trị. Không đi theo preset.")
                Chip {
                    text: I18n.tr("Thêm nguồn"); icon: "add"
                    enabled: page.scriptList.length < Sp.MAX && page.freePrefix() !== ""
                    onClicked: Config.set("launcher.scriptProviders", page.scriptList.concat([{ prefix: page.freePrefix(), label: "", icon: Sp.ICON, command: "", run: "" }]))
                }
            }
            // (a model of the count, each row reading its entry — tests/settings-list-editors.test.js)
            Repeater {
                model: page.scriptList.length
                StyledRect {
                    id: sp
                    required property int index
                    readonly property var modelData: page.scriptList[index] ?? ({})
                    readonly property string problem: Sp.problem(modelData, page.scriptList, page.builtinPrefixes)
                    property bool picking: false
                    Layout.fillWidth: true
                    Layout.leftMargin: Theme.padding.large * 2
                    implicitHeight: spCol.implicitHeight + Theme.padding.normal * 2
                    radius: Theme.rounding.normal
                    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                    ColumnLayout {
                        id: spCol
                        anchors.fill: parent
                        anchors.margins: Theme.padding.normal
                        spacing: Theme.spacing.small
                        RowLayout {
                            Layout.fillWidth: true
                            spacing: Theme.spacing.small
                            IconButton {
                                icon: sp.modelData.icon || Sp.ICON
                                type: sp.picking ? "filled" : "tonal"
                                tooltip: I18n.tr("Chọn icon")
                                onClicked: sp.picking = !sp.picking
                            }
                            TextBox { boxWidth: 60; placeholder: "$"; text: sp.modelData.prefix ?? ""; onCommitted: t => page.editScript(sp.index, "prefix", t.trim()) }
                            TextBox { boxWidth: 220; placeholder: I18n.tr("Tên (tuỳ chọn)"); text: sp.modelData.label ?? ""; onCommitted: t => page.editScript(sp.index, "label", t) }
                            Item { Layout.fillWidth: true }
                            IconButton { icon: "delete"; tooltip: I18n.tr("Xoá"); onClicked: Config.set("launcher.scriptProviders", page.scriptList.filter((e, i) => i !== sp.index)) }
                        }
                        Loader {
                            Layout.fillWidth: true
                            active: sp.picking
                            visible: active
                            sourceComponent: IconPicker { value: sp.modelData.icon ?? ""; onPicked: n => { page.editScript(sp.index, "icon", n); sp.picking = false; } }
                        }
                        SettingRow {
                            icon: "search"; title: I18n.tr("Lệnh tìm")
                            TextBox { boxWidth: 360; placeholder: "grep -ril -- \"$1\" ~/Notes"; text: sp.modelData.command ?? ""; onCommitted: t => page.editScript(sp.index, "command", t) }
                        }
                        SettingRow {
                            icon: "keyboard_return"; title: I18n.tr("Lệnh khi chọn"); description: I18n.tr("Trống: chép giá trị vào clipboard")
                            TextBox { boxWidth: 360; placeholder: "xdg-open \"$1\""; text: sp.modelData.run ?? ""; onCommitted: t => page.editScript(sp.index, "run", t) }
                        }
                        StyledText {
                            visible: sp.problem !== ""
                            text: sp.problem === "prefix" ? I18n.tr("Tiền tố phải là một dấu câu ASCII, vd $ ^ | ,")
                                : sp.problem === "builtin" ? I18n.tr("Tiền tố này đã dùng cho nguồn có sẵn")
                                : sp.problem === "duplicate" ? I18n.tr("Tiền tố trùng với nguồn ở trên")
                                : I18n.tr("Chưa có lệnh tìm — nguồn chưa dùng được")
                            color: Theme.colors.m3error
                            size: "small"
                            wrapMode: Text.Wrap
                            Layout.fillWidth: true
                        }
                    }
                }
            }
        }
    }
}
