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
                icon: "grid_view"; title: I18n.tr("Dạng hiển thị"); description: I18n.tr("Cũng đổi được bằng nút ở góc phải trình mở ứng dụng")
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
                description: I18n.tr("Lệnh gõ sau $ trong trình mở ứng dụng; tắt thì xoá lịch sử. Lệnh có thêm một dấu cách đầu không bao giờ được lưu")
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
                    model: L.engines(Config.get("launcher.engines", []))
                    Chip {
                        required property var modelData
                        text: modelData.label
                        icon: "travel_explore"
                        selected: L.engineOf(Config.get("launcher.webEngine", "google"), Config.get("launcher.engines", [])).id === modelData.id
                        onClicked: Config.set("launcher.webEngine", modelData.id)
                    }
                }
            }
            SettingRow {
                icon: "add_link"; title: I18n.tr("Công cụ tìm web tự thêm")
                description: engineBox.refused ? I18n.tr("Chưa đúng dạng: Tên | https://…%s… (%s là chỗ của từ cần tìm)") : I18n.tr("Mỗi mục: Tên | địa chỉ có %s ở chỗ của từ cần tìm, vd. Wikipedia | https://vi.wikipedia.org/w/index.php?search=%s")
            }
            ListEditor {
                id: engineBox
                accepts: l => !!L.parseEngine(l)
                Layout.fillWidth: true
                values: Config.get("launcher.engines", [])
                placeholder: I18n.tr("+ Tên | https://…%s")
                onEdited: list => {
                    Config.set("launcher.engines", list);
                    if (!L.engines(list).some(e => e.id === Config.get("launcher.webEngine", "google"))) Config.set("launcher.webEngine", "google");
                }
            }

            SectionTitle { text: "Ứng dụng đã ghim" }
            StyledText {
                visible: Apps.pinned.length === 0
                text: I18n.tr("Chưa có. Chuột phải vào một ứng dụng trong trình mở ứng dụng (hoặc Shift+Enter) → Ghim vào trình mở ứng dụng.")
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
                icon: "password"; title: I18n.tr("Không ghi khi app này đang được dùng")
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
                description: I18n.tr("Trong trình mở ứng dụng: nhấn Delete (hoặc Enter ở lệnh xoá lịch sử) hai lần")
                CfgSwitch { key: "clipboard.confirmDelete"; def: false }
            }
            SettingRow {
                icon: "inventory_2"; title: I18n.tr("Kho clipboard của Sell")
                description: Clipboard.switchError !== "" ? I18n.tr(Clipboard.switchError)
                    : Clipboard.switching ? I18n.tr("Đang dựng kho và chép lịch sử sang…")
                    : Clipboard.sell && Clipboard.oldHistory && Clipboard.switchLeft < 0 ? I18n.tr("Chưa xác minh được mục nào không chuyển sang kho; xoá lịch sử cũ có thể mất dữ liệu")
                    : Clipboard.sell && Clipboard.oldHistory && Clipboard.switchLeft > 0 ? I18n.tr("%1 mục cũ không chuyển sang được (quá lớn hoặc vượt giới hạn lịch sử); xoá lịch sử cũ sẽ mất chúng").arg(Clipboard.switchLeft)
                    : Clipboard.sell && Clipboard.damaged > 0 ? I18n.tr("%1 mục hỏng, không đọc được").arg(Clipboard.damaged)
                    : I18n.tr("Thay cliphist: giữ cả ảnh lớn hơn 5 MB, có thể mã hoá từng mục ngay khi chép. Lịch sử, ghim và thẻ được chép sang; dữ liệu cũ giữ nguyên tới khi bạn xoá")
                Component.onCompleted: Clipboard.lookOld()
                RowLayout {
                    spacing: Theme.spacing.small
                    InstallChip {
                        visible: Clipboard.needGo
                        packages: ["go"]
                        onInstalled: Clipboard.useStore(true)
                    }
                    Chip {
                        id: dropOld
                        property bool sure: false
                        visible: Clipboard.sell && Clipboard.oldHistory
                        text: sure ? I18n.tr("Bấm lần nữa để xoá") : I18n.tr("Xoá lịch sử cũ"); icon: sure ? "warning" : "delete"
                        onClicked: { if (sure) Clipboard.dropOld(); sure = !sure; }
                        Timer { running: dropOld.sure; interval: 4000; onTriggered: dropOld.sure = false }
                    }
                    StyledSwitch {
                        real: Clipboard.sell || Clipboard.switching
                        enabled: !Clipboard.switching && (Clipboard.sell ? Clipboard.canLeave : ClipCrypt.ready)
                        onToggled: Clipboard.useStore(checked)
                    }
                }
            }
            SettingRow {
                icon: "enhanced_encryption"; title: I18n.tr("Mã hoá lịch sử khi lưu đĩa")
                description: ClipCrypt.on && ClipCrypt.error !== "" ? I18n.tr(ClipCrypt.error)
                    : ClipCrypt.on && !ClipCrypt.ready ? I18n.tr("Đang mở lịch sử đã mã hoá…")
                    : Clipboard.sell ? I18n.tr("Từng mục được mã hoá trên đĩa ngay khi chép; khoá giữ trong ví khoá của hệ thống")
                    : I18n.tr("Lịch sử chỉ nằm trong RAM khi đang dùng; trên đĩa là tệp mã hoá, khoá giữ trong ví khoá của hệ thống. Lưu mỗi 10 phút, khi khoá màn và trước khi ngủ")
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

        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Đoạn văn mẫu" }
            SettingRow {
                icon: "text_snippet"; title: I18n.tr("Thêm và sửa đoạn mẫu")
                description: I18n.tr("Gõ & trong trình mở ứng dụng, Enter để chép vào clipboard. Trong nội dung: {date} {time} {datetime} {date:yyyy-MM-dd} {clipboard}; {{ }} = dấu ngoặc")
                Chip {
                    text: I18n.tr("Thêm đoạn"); icon: "add"
                    enabled: Snippets.list.length < Sn.MAX
                    onClicked: Snippets.put(Snippets.list.concat([{ key: Sn.newKey(Snippets.list), label: "", text: I18n.tr("Ngày {date}") }]))
                }
            }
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
                            Keys.onPressed: e => EmacsKeys.handle(snipText, e, [], false)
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

        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Nguồn tìm kiếm (tiền tố)" }
            StyledText {
                text: I18n.tr("Gõ / trong trình mở ứng dụng để xem các nguồn theo thứ tự này. Nguồn đã tắt: tiền tố thành chữ thường khi gõ; phím tắt mở thẳng nguồn đó vẫn dùng được.")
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
