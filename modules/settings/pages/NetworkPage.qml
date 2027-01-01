import QtQuick
import QtQuick.Layouts
import Quickshell.Bluetooth
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/vpnextra.js" as V
import "../../../lib/nmcli.js" as Nm
import "../../../lib/netprofile.js" as NP
import "../../../lib/reveal.js" as Rv
import "../../../lib/netusage.js" as NU

ColumnLayout {
    id: page

    readonly property var adapter: Bluetooth.defaultAdapter
    readonly property var devices: adapter?.devices.values ?? []
    readonly property var paired: devices.filter(d => d.paired || d.bonded)
    readonly property var others: devices.filter(d => !(d.paired || d.bonded)).sort((a, b) => (b.name ? 1 : 0) - (a.name ? 1 : 0))
    property string askFor: ""
    property bool startedDiscovery: false
    property bool showAllWifi: false
    property bool showSavedWifi: false
    property string openProfile: ""

    function wifiIcon(s: int): string {
        return s >= 75 ? "network_wifi" : s >= 50 ? "network_wifi_3_bar" : s >= 25 ? "network_wifi_2_bar" : "network_wifi_1_bar";
    }
    function devIcon(d: var): string {
        const i = d.icon ?? "";
        return i.includes("audio") || i.includes("headset") || i.includes("headphone") ? "headphones"
            : i.includes("mouse") ? "mouse" : i.includes("keyboard") ? "keyboard"
            : i.includes("phone") ? "smartphone" : i.includes("gaming") ? "sports_esports" : "bluetooth";
    }
    function toggleDiscovery(): void {
        if (!adapter) return;
        adapter.discovering = !adapter.discovering;
        startedDiscovery = adapter.discovering;
    }

    spacing: Theme.spacing.small
    Component.onCompleted: { if (Network.wifiEnabled) Network.scan(); NetProfiles.load(); }
    Component.onDestruction: if (startedDiscovery && adapter?.discovering) adapter.discovering = false

    SettingTabs {
        tabs: [{ label: I18n.tr("Wi-Fi & kết nối"), icon: "wifi" }, { label: I18n.tr("DNS & VPN"), icon: "dns" }, { label: I18n.tr("Chia sẻ & từ xa"), icon: "share" }, { label: I18n.tr("Tường lửa"), icon: "shield", visible: Firewall.installed }, { label: I18n.tr("Bluetooth"), icon: "bluetooth" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Wi-Fi" }
            SettingRow {
                icon: Network.icon()
                title: Network.kind === "ethernet" ? I18n.tr("Có dây: ") + Network.ssid : Network.kind === "wifi" ? Nm.ssidShown(Network.ssid, Rv.reveal).text : I18n.tr("Chưa kết nối")
                description: Network.kind === "wifi" ? I18n.tr("Tín hiệu ") + Network.strength + "%" : Network.wifiEnabled ? "" : I18n.tr("Wi-Fi đang tắt")
                Chip { visible: Network.kind === "wifi"; text: I18n.tr("Ngắt kết nối"); icon: "link_off"; onClicked: Network.disconnect() }
                StyledSwitch { checked: Network.wifiEnabled; onToggled: Network.setWifi(checked) }
            }
            RowLayout {
                visible: Network.wifiEnabled
                Layout.fillWidth: true
                StyledText { Layout.fillWidth: true; text: Network.scanning ? I18n.tr("Đang quét…") : Network.networks.length + I18n.tr(" mạng"); color: Theme.colors.m3onSurfaceVariant }
                Chip { text: I18n.tr("Quét lại"); icon: "refresh"; onClicked: Network.scan() }
            }
            StyledText {
                visible: Network.lastError !== ""
                Layout.fillWidth: true
                text: Network.lastError
                color: Theme.colors.m3error
                wrapMode: Text.Wrap
            }
            Repeater {
                model: !Network.wifiEnabled ? [] : page.showAllWifi ? Network.networks : Network.networks.slice(0, 8)
                ColumnLayout {
                    id: net
                    required property var modelData
                    readonly property bool saved: Network.known.indexOf(modelData.ssid) >= 0
                    readonly property bool busy: Network.connecting === modelData.ssid
                    Layout.fillWidth: true
                    spacing: 2
                    SettingRow {
                        icon: page.wifiIcon(net.modelData.signal)
                        readonly property var shown: Nm.ssidShown(net.modelData.ssid, Rv.reveal)
                        title: shown.text + (shown.hidden ? " · " + I18n.tr("tên có ký tự ẩn") : "")
                        description: [net.modelData.active ? I18n.tr("Đang kết nối") : "", net.busy ? I18n.tr("Đang kết nối…") : "", net.saved ? I18n.tr("Đã lưu") : "",
                                      net.modelData.secure ? I18n.tr("Có mật khẩu") : I18n.tr("Mở"), net.modelData.signal + "%"].filter(x => x).join(" · ")
                        MaterialIcon { visible: net.modelData.secure; icon: "lock"; color: Theme.colors.m3onSurfaceVariant }
                        IconButton { visible: net.saved; icon: "delete"; padding: 4; tooltip: I18n.tr("Quên mạng này"); confirm: I18n.tr("Bấm lần nữa để quên mạng này"); onClicked: Network.forget(net.modelData.ssid) }
                        Chip {
                            visible: !net.modelData.active && !net.busy
                            text: I18n.tr("Kết nối")
                            onClicked: {
                                if (net.modelData.secure && !net.saved) page.askFor = net.modelData.ssid;
                                else Network.connect(net.modelData.ssid, "");
                            }
                        }
                        Chip { visible: net.modelData.active; text: I18n.tr("Ngắt"); onClicked: Network.disconnect() }
                    }
                    RowLayout {
                        visible: page.askFor === net.modelData.ssid
                        Layout.fillWidth: true
                        Layout.leftMargin: Theme.padding.extraLarge
                        StyledRect {
                            Layout.fillWidth: true
                            implicitHeight: 40
                            radius: Theme.rounding.full
                            color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
                            TextInput {
                                id: pw
                                Keys.onPressed: e => EmacsKeys.handle(pw, e, [], true)
                                anchors.fill: parent
                                anchors.leftMargin: Theme.padding.large
                                anchors.rightMargin: Theme.padding.large
                                verticalAlignment: TextInput.AlignVCenter
                                echoMode: TextInput.Password
                                color: Theme.colors.m3onSurface
                                font.family: Theme.fontFamily
                                font.pixelSize: Theme.fontSize.normal
                                onVisibleChanged: { text = ""; if (visible) forceActiveFocus(); }
                                onAccepted: { Network.connect(net.modelData.ssid, text); text = ""; page.askFor = ""; }
                            }
                            StyledText { anchors.fill: parent; anchors.leftMargin: Theme.padding.large; visible: pw.text === ""; text: I18n.tr("Mật khẩu"); color: Theme.colors.m3outline }
                        }
                        Chip { text: I18n.tr("Huỷ"); onClicked: { pw.text = ""; page.askFor = ""; } }
                        Chip { text: I18n.tr("Kết nối"); selected: true; onClicked: { Network.connect(net.modelData.ssid, pw.text); pw.text = ""; page.askFor = ""; } }
                    }
                }
            }

            Chip {
                visible: Network.wifiEnabled && Network.networks.length > 8
                Layout.alignment: Qt.AlignHCenter
                text: page.showAllWifi ? I18n.tr("Thu gọn") : I18n.tr("Hiện tất cả (") + Network.networks.length + ")"
                icon: page.showAllWifi ? "expand_less" : "expand_more"
                onClicked: page.showAllWifi = !page.showAllWifi
            }

            HiddenWifi { visible: Network.wifiEnabled }

            SectionTitle { text: I18n.tr("Mạng dây và Wi-Fi") }
            StyledText {
                visible: NetProfiles.profiles.length === 0
                text: I18n.tr("Chưa có hồ sơ mạng dây hay Wi-Fi nào")
                color: Theme.colors.m3onSurfaceVariant
            }
            Connections {
                target: Network
                function onWifiSsidChanged() { NetProfiles.load(); }
                function onKindChanged() { NetProfiles.load(); }
            }
            Repeater {
                id: profRep
                readonly property var shown: page.showSavedWifi ? NetProfiles.split.main.concat(NetProfiles.split.saved) : NetProfiles.split.main
                readonly property string uuids: JSON.stringify(shown.map(p => p.uuid))
                model: JSON.parse(uuids)
                NetProfileCard {
                    required property string modelData
                    prof: profRep.shown.find(p => p.uuid === modelData) ?? NP.blank(modelData)
                    open: page.openProfile === modelData
                    onToggled: page.openProfile = open ? "" : modelData
                }
            }
            Chip {
                visible: NetProfiles.split.saved.length > 0
                Layout.alignment: Qt.AlignHCenter
                text: page.showSavedWifi ? I18n.tr("Thu gọn") : I18n.tr("Wi-Fi đã lưu (%1)").arg(NetProfiles.split.saved.length)
                icon: page.showSavedWifi ? "expand_less" : "expand_more"
                onClicked: page.showSavedWifi = !page.showSavedWifi
            }

            SectionTitle { text: I18n.tr("Dữ liệu mạng đã dùng") }
            SettingRow {
                icon: "data_usage"; title: I18n.tr("Đếm dữ liệu mạng theo ngày và tháng")
                description: I18n.tr("Chỉ card thật (không tính VPN, Docker, loopback); giữ 13 tháng trên máy này; xem ở bảng Wi-Fi")
                CfgSwitch { key: "network.usage"; def: true }
            }
            SettingRow {
                enabled: NetUsage.on; opacity: enabled ? 1 : 0.4; icon: "speed"; title: I18n.tr("Giới hạn mỗi tháng")
                description: I18n.tr("Báo một lần ở 80% và một lần ở 100%; 0 = không giới hạn")
                CfgSlider { from: 0; to: 5000; stepSize: 10; suffix: " GB"; key: "network.usageLimitGB"; def: 0 }
            }
            SettingRow {
                visible: NetUsage.hasData
                icon: "bar_chart"; title: I18n.tr("Dữ liệu đã đếm")
                description: I18n.tr("Hôm nay") + ": " + NU.human(NetUsage.today.rx + NetUsage.today.tx) + " · " + I18n.tr("Tháng này") + ": " + NU.human(NetUsage.month.rx + NetUsage.month.tx)
                Chip {
                    property bool armed: false
                    text: armed ? I18n.tr("Bấm lần nữa để xoá") : I18n.tr("Xoá hết")
                    icon: "delete_sweep"
                    selected: armed
                    onClicked: { if (armed) NetUsage.clear(); armed = !armed; }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "DNS" }
            SettingRow {
                icon: "dns"; title: I18n.tr("Máy chủ DNS")
                description: (NetProfiles.perProfile ? I18n.tr("Mọi kết nối, trừ mạng dùng DNS riêng") : VpnExtra.dnsGlobalMode ? I18n.tr("Mọi kết nối, cả Wi-Fi") : I18n.tr("Kết nối đang dùng")) + " · "
                    + (VpnExtra.dnsError || (VpnExtra.dnsGlobalMode || VpnExtra.dnsDev ? (VpnExtra.dnsShown ? VpnExtra.dnsShown : I18n.tr("Máy chủ DNS mạng cấp")) : I18n.tr("Không có kết nối mạng")))
                Component.onCompleted: VpnExtra.readDevDns()
                ChipFlow {
                    model: V.DNS_PRESETS.concat([Object.assign({ servers: VpnExtra.dnsCustom }, V.DNS_CUSTOM)])
                    delegate: Chip {
                        required property var modelData
                        text: I18n.tr(modelData.label)
                        tooltip: modelData.servers || I18n.tr("Máy chủ DNS mạng cấp")
                        selected: VpnExtra.dnsChoice === modelData.id
                        enabled: (VpnExtra.dnsGlobalMode || VpnExtra.dnsDev !== "") && !VpnExtra.dnsBusy && (modelData.id !== "custom" || VpnExtra.dnsCustom !== "")
                        onClicked: { const e = VpnExtra.switchDns(modelData.id); if (e) VpnExtra.dnsError = e; }
                    }
                }
            }
            SettingRow {
                visible: VpnExtra.dnsNotApplied
                icon: "warning"; title: I18n.tr("DNS đã chọn chưa áp dụng")
                description: I18n.tr("systemd-resolved đang dùng DNS dự phòng có sẵn, không qua TLS. Áp dụng lại để ghi cấu hình của nó.")
                Chip { text: I18n.tr("Áp dụng lại"); icon: "refresh"; selected: true; enabled: !VpnExtra.dnsBusy; onClicked: { const e = VpnExtra.reapplyDns(); if (e) VpnExtra.dnsError = e; } }
            }
            SettingRow {
                id: dnsBackup
                readonly property var picked: VpnExtra.dnsFallbacks
                visible: VpnExtra.dnsGlobalMode && V.DNS_PRESETS.some(p => p.id === VpnExtra.dnsChoice && p.servers !== "")
                icon: "dns"; title: I18n.tr("DNS dự phòng")
                description: I18n.tr("Dùng khi máy chủ của nhà chính không trả lời, lần lượt theo thứ tự chọn. Không chọn = chỉ dùng nhà chính.")
                Repeater {
                    model: V.DNS_PRESETS.filter(p => p.servers !== "" && p.id !== VpnExtra.dnsChoice)
                    Chip {
                        required property var modelData
                        readonly property int order: dnsBackup.picked.indexOf(modelData.id)
                        text: (order >= 0 ? (order + 1) + " · " : "") + I18n.tr(modelData.label)
                        tooltip: modelData.servers
                        selected: order >= 0
                        enabled: !VpnExtra.dnsBusy
                        onClicked: {
                            const ids = order >= 0 ? dnsBackup.picked.filter(x => x !== modelData.id) : dnsBackup.picked.concat([modelData.id]);
                            const e = VpnExtra.setDnsFallbacks(ids);
                            if (e) VpnExtra.dnsError = e;
                        }
                    }
                }
            }
            SettingRow {
                icon: "edit"; title: I18n.tr("Máy chủ DNS tuỳ chỉnh")
                description: I18n.tr("IPv4 / IPv6, cách nhau bằng dấu phẩy; IP#tên cho DNS qua TLS")
                TextBox { boxWidth: 340; placeholder: "94.140.14.14, 94.140.15.15"; text: Config.get("network.dnsCustom", ""); onCommitted: t => Config.set("network.dnsCustom", t.trim()) }
            }

            SectionTitle { text: "Proxy" }
            ProxySection {}
            SectionTitle { text: "VPN" }
            SettingRow {
                icon: "vpn_lock"; title: I18n.tr("Nhập hồ sơ VPN")
                description: Network.vpnBusy ? I18n.tr("Đang thực hiện…") : Network.vpnError ? Network.vpnError
                    : I18n.tr("WireGuard (.conf) hoặc OpenVPN (.ovpn, cần networkmanager-openvpn)")
                Chip {
                    text: I18n.tr("Chọn tệp"); icon: "upload_file"
                    enabled: !FilePicker.busy && !Network.vpnBusy
                    onClicked: FilePicker.pick({ title: I18n.tr("Nhập hồ sơ VPN"), start: "~", filters: ["VPN | *.conf *.ovpn"] }, p => { if (p) Network.vpnImport(p); })
                }
            }
            Repeater {
                model: Network.vpns
                ColumnLayout {
                    id: vpnEntry
                    required property var modelData
                    property bool tuning: false
                    property bool dnsBad: false
                    property bool proxyBad: false
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                SettingRow {
                    id: vpnRow
                    readonly property var modelData: vpnEntry.modelData
                    property bool confirmDelete: false
                    Layout.leftMargin: Theme.padding.extraLarge
                    icon: modelData.active ? "vpn_lock" : "vpn_key"
                    title: modelData.name
                    description: (modelData.type === "wireguard" ? "WireGuard" : I18n.tr("VPN")) + (modelData.active ? " · " + I18n.tr("Đang kết nối") : "")
                        + (VpnExtra.proxies[modelData.uuid] ? " · " + I18n.tr("proxy") + " " + VpnExtra.proxies[modelData.uuid] : "")
                    IconButton {
                        icon: "tune"; padding: 4
                        tooltip: I18n.tr("DNS và proxy riêng")
                        onClicked: { vpnEntry.tuning = !vpnEntry.tuning; if (vpnEntry.tuning) VpnExtra.loadDns(vpnRow.modelData.uuid); }
                    }
                    IconButton {
                        icon: vpnRow.confirmDelete ? "delete_forever" : "delete"; padding: 4
                        enabled: !Network.vpnBusy
                        onClicked: { if (vpnRow.confirmDelete) Network.vpnDelete(vpnRow.modelData.uuid); else vpnRow.confirmDelete = true; }
                    }
                    Chip { visible: vpnRow.confirmDelete; text: I18n.tr("Huỷ"); onClicked: vpnRow.confirmDelete = false }
                    StyledSwitch {
                        checked: vpnRow.modelData.active
                        enabled: !Network.vpnBusy
                        onToggled: checked ? Network.vpnUp(vpnRow.modelData.uuid) : Network.vpnDown(vpnRow.modelData.uuid)
                    }
                }
                    GridLayout {
                        visible: vpnEntry.tuning
                        Layout.fillWidth: true
                        Layout.leftMargin: Theme.padding.extraLarge * 2
                        columns: 3
                        columnSpacing: Theme.spacing.small
                        rowSpacing: Theme.spacing.small
                        StyledText { text: I18n.tr("DNS") }
                        InputPill {
                            id: dnsField
                            Layout.fillWidth: true; implicitHeight: 36; fontSize: Theme.fontSize.normal
                            placeholder: I18n.tr("Trống = DNS của mạng · vd 1.1.1.1, 9.9.9.9")
                            error: vpnEntry.dnsBad
                            text: VpnExtra.dnsOf[vpnEntry.modelData.uuid] ?? ""
                            onAccepted: dnsApply.clicked()
                        }
                        Chip {
                            id: dnsApply
                            text: I18n.tr("Lưu"); icon: "check"
                            enabled: !Network.vpnBusy
                            onClicked: vpnEntry.dnsBad = !VpnExtra.setDns(vpnEntry.modelData.uuid, dnsField.text, vpnEntry.modelData.active)
                        }
                        StyledText { text: I18n.tr("Proxy") }
                        InputPill {
                            id: proxyField
                            Layout.fillWidth: true; implicitHeight: 36; fontSize: Theme.fontSize.normal
                            placeholder: I18n.tr("Trống = không · vd 10.0.0.1:3128 hoặc socks5://host:1080")
                            error: vpnEntry.proxyBad
                            text: VpnExtra.proxies[vpnEntry.modelData.uuid] ?? ""
                            onAccepted: proxyApply.clicked()
                        }
                        Chip {
                            id: proxyApply
                            text: I18n.tr("Lưu"); icon: "check"
                            onClicked: vpnEntry.proxyBad = !VpnExtra.setProxy(vpnEntry.modelData.uuid, proxyField.text)
                        }
                        StyledText {
                            Layout.columnSpan: 3
                            Layout.fillWidth: true
                            wrapMode: Text.WordWrap
                            color: VpnExtra.error ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
                            font.pixelSize: Theme.fontSize.small
                            text: VpnExtra.error ? VpnExtra.error
                                : I18n.tr("DNS lưu trong hồ sơ NetworkManager (đang kết nối thì kết nối lại). Proxy hệ thống (cài đặt proxy GNOME: ứng dụng GTK, Firefox, Chrome / Brave) bật khi hồ sơ này kết nối, ngắt thì trả lại như cũ")
                        }
                    }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Wake-on-LAN" }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Máy cần bật Wake-on-LAN trong BIOS và card mạng. Ô \"Wake-on-LAN\" trong bảng hệ thống gửi gói đánh thức (UDP, qua socat).")
            }
            Repeater {
                model: Wol.machines
                KeyRow {
                    required property var modelData
                    name: modelData.name
                    value: Wol.targetText(modelData)
                    onEdited: v => { if (!Wol.put(modelData.name, v)) wolMsg.text = I18n.tr("Sai định dạng: MAC [broadcast[:cổng]]"); else wolMsg.text = ""; }
                    onRemoved: Wol.remove(modelData.name)
                }
            }
            AddRow {
                hint: I18n.tr("tên + MAC [broadcast[:cổng]] (vd: NAS aa:bb:cc:dd:ee:ff 192.168.1.255)")
                onAdded: (k, v) => { wolMsg.text = Wol.put(k, v) ? "" : I18n.tr("Sai định dạng: MAC [broadcast[:cổng]]"); }
            }
            StyledText { id: wolMsg; visible: text !== ""; size: "small"; color: Theme.colors.m3error }

            SectionTitle { text: "Desktop từ xa" }
            SettingRow {
                icon: "lan"
                title: I18n.tr("Cho máy khác trong mạng kết nối")
                description: I18n.tr("Tắt: chỉ máy này (127.0.0.1, dùng qua đường hầm SSH). Bật: mọi địa chỉ — chỉ chạy khi VNC đã có mật khẩu (đặt trong cấu hình của wayvnc).")
                StyledSwitch { checked: Config.get("remoteDesktop.lan", false); onToggled: Config.set("remoteDesktop.lan", checked) }
            }
            SettingRow {
                icon: "pin"
                title: I18n.tr("Cổng VNC")
                InputPill {
                    implicitWidth: 110; implicitHeight: 36; fontSize: Theme.fontSize.normal
                    text: String(Config.get("remoteDesktop.port", 5900))
                    error: !(parseInt(text) > 0 && parseInt(text) < 65536)
                    onAccepted: if (!error) Config.set("remoteDesktop.port", parseInt(text))
                }
            }

            SectionTitle { text: "Chia sẻ tệp LAN (LocalSend)" }
            SettingRow {
                icon: "badge"
                title: I18n.tr("Tên máy khi chia sẻ")
                description: I18n.tr("Tên thiết bị LocalSend khác thấy. Trống = một tên Linux-XXXXXX (không lộ tên máy). Gửi tệp: gõ /lan trong launcher")
                InputPill {
                    implicitWidth: 200; implicitHeight: 36; fontSize: Theme.fontSize.normal
                    text: Config.get("localsend.alias", "")
                    placeholder: I18n.tr("Tên máy")
                    onAccepted: Config.set("localsend.alias", text.trim().slice(0, 64))
                }
            }
            SettingRow {
                icon: "download"
                title: I18n.tr("Nhận tệp từ thiết bị khác")
                description: LocalSend.serverError || I18n.tr("Mở cổng 53317 (HTTPS) trong mạng, máy khác thấy máy này. Mỗi lần nhận đều hỏi (Nhận / Từ chối, không trả lời trong 60 giây là từ chối). Tường lửa phải mở cổng 53317 (UDP, TCP)")
                StyledSwitch { checked: Config.get("localsend.receive", false); onToggled: Config.set("localsend.receive", checked) }
            }
            SettingRow {
                icon: "folder"
                title: I18n.tr("Lưu tệp nhận được vào")
                description: I18n.tr("Trống = thư mục Tải về. Tên trùng thì thêm (1), (2)…, không ghi đè")
                PathBox { boxWidth: 260; folder: true; placeholder: "~/Downloads"; text: Config.get("localsend.folder", ""); onCommitted: t => Config.set("localsend.folder", t.trim()) }
            }
        }
        FirewallSection { Layout.fillWidth: true }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: I18n.tr("Bluetooth") }
            StyledText { visible: !page.adapter; text: I18n.tr("Không tìm thấy bộ điều hợp Bluetooth"); color: Theme.colors.m3onSurfaceVariant }
            SettingRow {
                visible: !!page.adapter
                icon: page.adapter?.enabled ? "bluetooth" : "bluetooth_disabled"
                title: page.adapter?.name ?? I18n.tr("Bluetooth")
                description: page.adapter?.enabled ? I18n.tr("Đang bật") : I18n.tr("Đang tắt")
                StyledSwitch { checked: page.adapter?.enabled ?? false; onToggled: { Sounds.play(checked ? "powerOn" : "powerOff"); page.adapter.enabled = checked; } }
            }
            SettingRow {
                visible: !!page.adapter?.enabled
                icon: "visibility"; title: I18n.tr("Cho phép thiết bị khác tìm thấy"); description: I18n.tr("Tự tắt sau ") + Math.round((page.adapter?.discoverableTimeout ?? 180) / 60) + I18n.tr(" phút")
                StyledSwitch { checked: page.adapter?.discoverable ?? false; onToggled: page.adapter.discoverable = checked }
            }
            SettingRow {
                icon: "key"; title: I18n.tr("Hỏi mã khi ghép đôi"); description: I18n.tr("Agent ghép đôi của shell (passkey / PIN). Tắt nếu dùng agent khác")
                CfgSwitch { key: "bluetooth.agent"; def: true }
            }

            StyledText { visible: page.paired.length > 0; text: I18n.tr("Thiết bị đã ghép"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            Repeater {
                model: page.adapter?.enabled ? page.paired : []
                SettingRow {
                    required property var modelData
                    icon: page.devIcon(modelData)
                    title: modelData.name || modelData.address
                    description: [modelData.connected ? I18n.tr("Đã kết nối") : "", modelData.state === BluetoothDeviceState.Connecting ? I18n.tr("Đang kết nối…") : "",
                                  modelData.batteryAvailable ? "Pin " + Math.round(modelData.battery * 100) + "%" : "",
                                  modelData.trusted ? I18n.tr("Tin cậy") : ""].filter(x => x).join(" · ") || modelData.address
                    IconButton {
                        icon: BtSend.sending === modelData.address ? "sync" : "upload_file"; padding: 4
                        tooltip: I18n.tr("Gửi tệp qua Bluetooth")
                        disabled: BtSend.busy
                        onClicked: BtSend.send(modelData.address, modelData.name || modelData.address)
                    }
                    IconButton { icon: modelData.trusted ? "verified_user" : "shield"; toggled: modelData.trusted; padding: 4; tooltip: modelData.trusted ? I18n.tr("Bỏ tin cậy") : I18n.tr("Tin cậy"); onClicked: modelData.trusted = !modelData.trusted }
                    IconButton { icon: "delete"; padding: 4; tooltip: I18n.tr("Quên thiết bị này"); confirm: I18n.tr("Bấm lần nữa để quên thiết bị này"); onClicked: { Sounds.play("disconnect"); modelData.forget(); } }
                    Chip {
                        text: modelData.connected ? I18n.tr("Ngắt") : I18n.tr("Kết nối")
                        onClicked: {
                            if (modelData.connected) { Sounds.play("disconnect"); modelData.disconnect(); }
                            else modelData.connect();
                        }
                    }
                }
            }

            RowLayout {
                visible: !!page.adapter?.enabled
                Layout.fillWidth: true
                Layout.topMargin: Theme.spacing.small
                StyledText { Layout.fillWidth: true; text: page.adapter?.discovering ? I18n.tr("Đang tìm thiết bị…") : I18n.tr("Thiết bị khác"); font.weight: Font.DemiBold }
                Chip { text: page.adapter?.discovering ? I18n.tr("Dừng") : I18n.tr("Tìm thiết bị"); icon: page.adapter?.discovering ? "stop" : "search"; onClicked: page.toggleDiscovery() }
            }
            Repeater {
                model: page.adapter?.enabled ? page.others.slice(0, 30) : []
                SettingRow {
                    required property var modelData
                    icon: page.devIcon(modelData)
                    title: modelData.name || modelData.address
                    description: modelData.pairing ? I18n.tr("Đang ghép đôi…") : modelData.address
                    Chip { visible: modelData.pairing; text: I18n.tr("Huỷ"); onClicked: modelData.cancelPair() }
                    Chip { visible: !modelData.pairing; text: I18n.tr("Ghép đôi"); onClicked: modelData.pair() }
                }
            }
        }
    }
}
