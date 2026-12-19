import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/netprofile.js" as P
import "../../lib/vpnextra.js" as V

// 6.156: one NetworkManager profile (a wired one, or the Wi-Fi in use) — its row, and under it the IP
// settings: IPv4 / IPv6 method, address, gateway, DNS, route metric, MTU, connect automatically
// (lib/netprofile.js, services/NetProfiles.qml). Settings → Network.
ColumnLayout {
    id: card

    required property var prof
    property bool open: false
    signal toggled()
    readonly property bool busy: NetProfiles.busyUuid === prof.uuid

    // the fields as typed (strings / bools), back to the profile's on reset()
    property bool ac: true
    property string mtu: ""
    property string m4: "auto"
    property string a4: ""
    property string g4: ""
    property string d4: ""
    property bool i4: false
    property string r4: ""
    property string m6: "auto"
    property string a6: ""
    property string g6: ""
    property string d6: ""
    property bool i6: false
    property string r6: ""
    property string dnsMode: "auto"   // a DNS chip: shared | auto | a preset id | custom (the two fields shown)
    property var dnsFb: []             // 6.101.1: with a preset, the backup providers after it, in order
    readonly property bool dnsPreset: V.DNS_PRESETS.some(x => x.id === dnsMode && x.servers !== "")
    function fillDns(): void { const f = P.dnsFillFb(V.DNS_PRESETS, dnsMode, dnsFb); if (f) { d4 = f.v4; d6 = f.v6; } }
    property string lanName: ""        // 6.157.1: the wired card's name as typed
    property string lanMsg: ""
    readonly property string cardDev: prof.device || prof.iface
    property var problems: ({})
    property bool saved: false

    function reset(): void {
        const p = prof;
        ac = p.autoconnect; mtu = p.mtu;
        m4 = p.v4.method; a4 = p.v4.addresses; g4 = p.v4.gateway; d4 = p.v4.dns; i4 = p.v4.ignoreAutoDns; r4 = p.v4.metric;
        m6 = p.v6.method; a6 = p.v6.addresses; g6 = p.v6.gateway; d6 = p.v6.dns; i6 = p.v6.ignoreAutoDns; r6 = p.v6.metric;
        const pick = P.dnsPickFb(V.DNS_PRESETS, d4, d6);
        dnsMode = VpnExtra.dnsSharedAvail && !NetProfiles.isOwn(p.uuid) ? "shared" : pick.id;
        // (with the shared DNS the profile holds a copy of the shared servers: no backups of its own)
        dnsFb = dnsMode === "shared" ? [] : pick.fallbacks;
        lanName = cardDev; lanMsg = "";
        problems = {}; saved = false;
    }
    function form(): var {
        return { autoconnect: ac, mtu: mtu,
                 v4: { method: m4, addresses: a4, gateway: g4, dns: d4, ignoreAutoDns: i4, metric: r4 },
                 v6: { method: m6, addresses: a6, gateway: g6, dns: d6, ignoreAutoDns: i6, metric: r6 } };
    }
    function save(): void {
        const f = form();
        problems = P.check(f);
        if (Object.keys(problems).length) return;
        saved = NetProfiles.apply(prof, f, dnsMode !== "shared");
    }
    function problemText(fam: int, e: string): string {
        const v = fam === 6 ? "IPv6: " : "IPv4: ";
        if (e === "addresses") return v + (fam === 6 ? I18n.tr("địa chỉ cần dạng fd00::10/64") : I18n.tr("địa chỉ cần dạng 192.168.1.10/24"));
        if (e === "gateway") return v + I18n.tr("cổng mặc định không phải địa chỉ IP hợp lệ");
        if (e === "subnet") return v + I18n.tr("cổng mặc định không cùng mạng với địa chỉ (gõ nhầm một số?)");
        if (e === "dns") return v + I18n.tr("DNS là địa chỉ IP (hoặc IP#tên), cách nhau bằng dấu phẩy");
        if (e === "metric") return v + I18n.tr("độ ưu tiên tuyến là số nguyên ≥ 0");
        return "";
    }
    readonly property string problemLine: [problemText(4, problems.v4 ?? ""), problemText(6, problems.v6 ?? ""),
        problems.mtu ? I18n.tr("MTU từ 68 đến 65535") : ""].filter(x => x).join(" · ")

    onProfChanged: reset()
    Component.onCompleted: reset()
    Layout.fillWidth: true
    spacing: Theme.spacing.small

    SettingRow {
        Layout.leftMargin: Theme.padding.extraLarge
        icon: card.prof.type === "wifi" ? "wifi" : "lan"
        title: card.prof.id
        description: [card.prof.device || card.prof.iface,
                      card.prof.active ? I18n.tr("Đã kết nối") : I18n.tr("Chưa kết nối"),
                      card.prof.v4.method === "manual" ? I18n.tr("IP tĩnh ") + card.prof.v4.addresses + (card.prof.v4.gateway ? " → " + card.prof.v4.gateway : "")
                          : card.prof.v4.method === "auto" ? I18n.tr("IP tự động (DHCP)") : "IPv4: " + card.prof.v4.method]
            .filter(x => x).join(" · ")
        IconButton {
            icon: card.open ? "expand_less" : "tune"; padding: 4
            tooltip: I18n.tr("Cài đặt IP, DNS, MTU")
            onClicked: card.toggled()
        }
    }

    GridLayout {
        visible: card.open
        Layout.fillWidth: true
        Layout.leftMargin: Theme.padding.extraLarge * 2
        columns: 2
        columnSpacing: Theme.spacing.normal
        rowSpacing: Theme.spacing.small

        // 6.157.1: the wired card's name (a .link file by its MAC — from the next start)
        StyledText { visible: card.prof.type === "ethernet"; text: I18n.tr("Tên card"); Layout.alignment: Qt.AlignTop; Layout.topMargin: 8 }
        ColumnLayout {
            visible: card.prof.type === "ethernet"
            Layout.fillWidth: true
            spacing: 2
            RowLayout {
                Layout.fillWidth: true
                InputPill {
                    Layout.fillWidth: true; implicitHeight: 36; fontSize: Theme.fontSize.normal
                    placeholder: card.cardDev || "lan0"
                    error: card.lanMsg !== "" && NetProfiles.errorUuid !== card.prof.uuid
                    text: card.lanName; onTextChanged: card.lanName = text
                }
                Chip {
                    text: I18n.tr("Đổi tên"); icon: "edit"
                    enabled: !card.busy && card.lanName !== "" && card.lanName !== card.cardDev && card.lanName !== NetProfiles.link.name
                    onClicked: card.lanMsg = NetProfiles.setLanName(card.prof, card.lanName.trim())
                }
                Chip {
                    visible: NetProfiles.link.name !== ""
                    text: I18n.tr("Bỏ tên riêng"); icon: "undo"
                    tooltip: I18n.tr("Card lấy lại tên hệ thống đặt (vd enp7s0) từ lần khởi động sau")
                    enabled: !card.busy
                    onClicked: card.lanMsg = NetProfiles.setLanName(card.prof, "")
                }
            }
            StyledText {
                Layout.fillWidth: true
                wrapMode: Text.WordWrap
                font.pixelSize: Theme.fontSize.small
                color: card.lanMsg ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
                text: card.lanMsg ? card.lanMsg
                    : NetProfiles.link.name && NetProfiles.link.name !== card.cardDev
                        ? I18n.tr("Thành %1 sau khi khởi động lại (MAC %2)").arg(NetProfiles.link.name).arg(NetProfiles.link.mac)
                    : NetProfiles.link.name ? I18n.tr("Tên riêng theo MAC %1").arg(NetProfiles.link.mac)
                    : I18n.tr("Tên hệ thống đặt; tên mới có hiệu lực sau khi khởi động lại")
            }
        }

        StyledText { text: I18n.tr("Tự kết nối") }
        StyledSwitch { checked: card.ac; onToggled: card.ac = checked }

        StyledText { text: "DNS"; Layout.alignment: Qt.AlignTop; Layout.topMargin: 8 }
        Flow {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            Repeater {
                // (the shared DNS: only when there is one — the global file, its helper, or per-profile mode)
                model: (VpnExtra.dnsSharedAvail ? [{ id: "shared", label: "" }] : []).concat(V.DNS_PRESETS, [V.DNS_CUSTOM])
                Chip {
                    required property var modelData
                    text: modelData.id === "shared" ? I18n.tr("Dùng DNS chung") : I18n.tr(modelData.label)
                    tooltip: modelData.id === "shared" ? I18n.tr("DNS chung của mọi mạng (mục DNS bên dưới): ") + (VpnExtra.dnsSharedText || I18n.tr("Máy chủ DNS mạng cấp"))
                        : modelData.id === "custom" ? I18n.tr("Tự gõ máy chủ DNS cho IPv4 / IPv6")
                        : modelData.servers || I18n.tr("Máy chủ DNS mạng cấp")
                    selected: card.dnsMode === modelData.id
                    onClicked: {
                        const fromPreset = card.dnsPreset;
                        card.dnsMode = modelData.id;
                        if (modelData.id === "custom" || modelData.id === "shared") return;
                        if (modelData.id === "auto") { card.d4 = ""; card.d6 = ""; return; }
                        // into its own provider from the shared / automatic / typed DNS: no backup until picked, in
                        // the order picked (as the installer's choice); between providers the picked ones stay
                        card.dnsFb = fromPreset ? card.dnsFb.filter(x => x !== modelData.id) : [];
                        card.fillDns();
                    }
                }
            }
        }
        // 6.101.1: the backup providers of the network's own DNS (as the shared one's), in the order picked
        StyledText { visible: card.dnsPreset; text: I18n.tr("DNS dự phòng"); Layout.alignment: Qt.AlignTop; Layout.topMargin: 8 }
        Flow {
            visible: card.dnsPreset
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            Repeater {
                model: V.DNS_PRESETS.filter(x => x.servers !== "" && x.id !== card.dnsMode)
                Chip {
                    required property var modelData
                    readonly property int order: card.dnsFb.indexOf(modelData.id)
                    text: (order >= 0 ? (order + 1) + " · " : "") + I18n.tr(modelData.label)
                    tooltip: modelData.servers
                    selected: order >= 0
                    onClicked: {
                        card.dnsFb = order >= 0 ? card.dnsFb.filter(x => x !== modelData.id) : card.dnsFb.concat([modelData.id]);
                        card.fillDns();
                    }
                }
            }
        }
        StyledText { text: I18n.tr("Kích thước gói (MTU)") }
        InputPill {
            Layout.fillWidth: true; implicitHeight: 36; fontSize: Theme.fontSize.normal
            placeholder: I18n.tr("Trống = tự động · vd 1500")
            error: !!card.problems.mtu
            text: card.mtu; onTextChanged: card.mtu = text
        }

        Repeater {
            model: [4, 6]
            GridLayout {
                id: fam
                required property int modelData
                readonly property bool v6: modelData === 6
                readonly property string method: v6 ? card.m6 : card.m4
                readonly property bool manual: method === "manual"
                readonly property bool bad: !!(v6 ? card.problems.v6 : card.problems.v4)
                function put(k: string, v: var): void { card[k + (fam.v6 ? "6" : "4")] = v; }
                Layout.columnSpan: 2
                Layout.fillWidth: true
                columns: 2
                columnSpacing: Theme.spacing.normal
                rowSpacing: Theme.spacing.small

                StyledText { text: fam.v6 ? "IPv6" : "IPv4"; font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
                Segmented {
                    Layout.topMargin: Theme.spacing.small
                    options: P.methods(fam.modelData, fam.method)
                    value: fam.method
                    onPicked: v => fam.put("m", v)
                }
                StyledText { visible: fam.manual; text: I18n.tr("Địa chỉ") }
                InputPill {
                    visible: fam.manual
                    Layout.fillWidth: true; implicitHeight: 36; fontSize: Theme.fontSize.normal
                    placeholder: fam.v6 ? "fd00::10/64" : "192.168.1.10/24"
                    error: fam.bad
                    text: fam.v6 ? card.a6 : card.a4; onTextChanged: fam.put("a", text)
                }
                StyledText { visible: fam.manual; text: I18n.tr("Cổng mặc định") }
                InputPill {
                    visible: fam.manual
                    Layout.fillWidth: true; implicitHeight: 36; fontSize: Theme.fontSize.normal
                    placeholder: fam.v6 ? "fd00::1" : "192.168.1.1"
                    error: fam.bad
                    text: fam.v6 ? card.g6 : card.g4; onTextChanged: fam.put("g", text)
                }
                StyledText { visible: fam.method !== "disabled" && card.dnsMode === "custom"; text: "DNS" }
                InputPill {
                    visible: fam.method !== "disabled" && card.dnsMode === "custom"
                    Layout.fillWidth: true; implicitHeight: 36; fontSize: Theme.fontSize.normal
                    placeholder: fam.manual && !fam.v6 ? I18n.tr("Trống = dùng cổng mặc định · vd 1.1.1.1, 8.8.8.8")
                        : I18n.tr("Trống = DNS mạng cấp · vd ") + (fam.v6 ? "2606:4700:4700::1111" : "1.1.1.1, 8.8.8.8")
                    error: fam.bad
                    text: fam.v6 ? card.d6 : card.d4; onTextChanged: fam.put("d", text)
                }
                // (its own servers only: with the shared DNS or the network's there is nothing to choose)
                StyledText { visible: fam.method === "auto" && card.dnsMode !== "shared" && card.dnsMode !== "auto"; text: I18n.tr("Chỉ DNS tự đặt") }
                StyledSwitch {
                    visible: fam.method === "auto" && card.dnsMode !== "shared" && card.dnsMode !== "auto"
                    checked: fam.v6 ? card.i6 : card.i4
                    onToggled: fam.put("i", checked)
                }
                StyledText { visible: fam.method !== "disabled"; text: I18n.tr("Độ ưu tiên tuyến") }
                InputPill {
                    visible: fam.method !== "disabled"
                    Layout.fillWidth: true; implicitHeight: 36; fontSize: Theme.fontSize.normal
                    placeholder: I18n.tr("Trống = tự động · nhỏ hơn được ưu tiên")
                    error: fam.bad
                    text: fam.v6 ? card.r6 : card.r4; onTextChanged: fam.put("r", text)
                }
            }
        }

        StyledText {
            Layout.columnSpan: 2
            Layout.fillWidth: true
            wrapMode: Text.WordWrap
            font.pixelSize: Theme.fontSize.small
            color: card.problemLine || NetProfiles.errorUuid === card.prof.uuid ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
            text: card.problemLine ? card.problemLine
                : NetProfiles.errorUuid === card.prof.uuid ? NetProfiles.error
                : card.busy ? I18n.tr("Đang áp dụng…")
                : I18n.tr("Lưu vào hồ sơ NetworkManager (hỏi mật khẩu quản trị); đang kết nối thì kết nối lại ngay. IP tĩnh không nhận DNS từ mạng: để trống DNS thì dùng cổng mặc định")
        }
        RowLayout {
            Layout.columnSpan: 2
            Item { Layout.fillWidth: true }
            Chip { text: I18n.tr("Hoàn tác"); icon: "undo"; enabled: !card.busy; onClicked: card.reset() }
            Chip { text: I18n.tr("Lưu"); icon: "check"; selected: true; enabled: !card.busy && NetProfiles.busyUuid === ""; onClicked: card.save() }
        }
    }
}
