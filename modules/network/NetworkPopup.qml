import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import Quickshell.Bluetooth
import Quickshell.Services.Pipewire
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/orbit.js" as Orbit
import "../../lib/audiodev.js" as AD
import "../../lib/proc.js" as Proc
import "../../lib/vpnextra.js" as V
import "../../lib/nmcli.js" as Nm
import "../../lib/reveal.js" as Rv

// Wi-Fi / Bluetooth / sound popup in an orbit layout:
// the connected network/device is the core (hold to disconnect), others orbit around it.
// Sound: the core is the device (or app) whose volume the one slider sets; the inner orbit is the
// output/input devices (click = show it in the core, hold = make it the default), the outer one the
// apps playing — the two turn opposite ways.
DrawerWindow {
    id: win
    // on this screen's bar edge (a vertical bar: out of its side)
    readonly property var place: Theme.panelPlaceFor(screen.name, "end", true)

    open: ShellState.openPanel === "network"
    readonly property string mode: ShellState.networkMode
    readonly property bool wifi: mode === "wifi"
    property bool showInfo: false      // 6.18
    readonly property bool audio: mode === "audio"

    // ── sound ──
    // (outputs the user hid, audio.ignoredSinks — 6.45 — are left out; the default one always shows)
    readonly property var devNodes: Pipewire.nodes.values.filter(n => n.audio && !n.isStream && n.name !== "sell_eq_input"
        && (!n.isSink || Audio.prefs.ignored.indexOf(n.name) < 0 || n === Pipewire.defaultAudioSink))
    PwObjectTracker { objects: win.devNodes }
    readonly property string outName: Audio.outputName
    readonly property string inName: Pipewire.defaultAudioSource?.name ?? ""
    property var selNode: null
    readonly property var sel: selNode && (win.devNodes.indexOf(selNode) >= 0 || Audio.appStreams.indexOf(selNode) >= 0) ? selNode
        : (win.devNodes.find(n => n.name === win.outName) ?? Pipewire.defaultAudioSink)
    function devLabel(n: var): string { return n?.description || n?.nickname || n?.name || ""; }
    function devIcon(n: var): string {
        const s = ((n?.name ?? "") + " " + devLabel(n)).toLowerCase();
        if (!n?.isSink) return "mic";      // (a headset's mic and speaker share one name: the icon tells them apart)
        if (s.includes("bluez")) return "headphones";
        if (s.includes("hdmi") || s.includes("displayport")) return "tv";
        if (s.includes("usb") || s.includes("headset")) return "headphones";
        return "speaker";
    }
    function isDefault(n: var): bool { return n.isSink ? n.name === outName : n.name === inName; }
    function makeDefault(n: var): void {
        if (!n.isSink) { Pipewire.preferredDefaultAudioSource = n; return; }
        Audio.setOutput(n);
    }
    // the shown device's card profiles (Bluetooth A2DP ↔ headset with mic, HDMI / S/PDIF…): pactl is
    // read when the sound view opens / another device is shown, and after a switch
    property var cards: []
    readonly property var selProfiles: selIsApp || !sel ? AD.profilesFor([], -1, true) : AD.profilesFor(cards, sel.properties?.["device.id"] ?? -1, sel.isSink)
    readonly property bool cardsWanted: open && audio && !selIsApp
    onCardsWantedChanged: if (cardsWanted) cardsProc.running = true
    onSelChanged: if (cardsWanted && !cardsProc.running) cardsProc.running = true
    Process {
        id: cardsProc
        command: Proc.run(AD.CARDS_ARGV)
        stdout: StdioCollector { onStreamFinished: win.cards = AD.parseCards(text) }
    }
    Process {
        id: profileProc
        onExited: cardsProc.running = true
    }
    function setProfile(name: string): void {
        if (profileProc.running || !selProfiles.card || name === selProfiles.active) return;
        profileProc.command = AD.setProfileArgv(selProfiles.card, name);
        profileProc.running = true;
    }
    // 6.102.1: a Bluetooth card in A2DP: its codecs (SBC, AAC, LDAC, aptX… — what the device and PipeWire share)
    property var codecs: ({ list: [], current: "" })
    readonly property string codecCard: cardsWanted && AD.isBluez(selProfiles.card) && /^a2dp/.test(selProfiles.active) ? selProfiles.card : ""
    onCodecCardChanged: readCodecs()
    function readCodecs(): void {
        codecs = { list: [], current: "" };
        const a = AD.codecReadArgv(codecCard);
        if (!a || codecProc.running) return;
        codecProc.command = Proc.run(a);
        codecProc.running = true;
    }
    function setCodec(name: string): void {
        const a = AD.codecSetArgv(codecCard, name);
        if (!a || codecSet.running || name === codecs.current) return;
        codecSet.command = Proc.run(a);
        codecSet.running = true;
    }
    Process { id: codecProc; stdout: StdioCollector { onStreamFinished: win.codecs = AD.parseCodecs(text) } }
    Process { id: codecSet; onExited: win.readCodecs() }
    readonly property bool selIsApp: !!sel && Audio.appStreams.indexOf(sel) >= 0
    readonly property var selApp: selIsApp ? Audio.streamApp(sel) : null
    readonly property var devOrbit: devNodes.map(n => ({ key: n.name, node: n }))
    readonly property var appOrbit: Audio.appStreams.map(n => ({ key: String(n.id), node: n }))
    readonly property var adapter: Bluetooth.defaultAdapter

    // Core (connected) + orbiting items
    // the centre: a connected device the user clicked (pickBt), else the first connected one
    property string pickBt: ""
    readonly property var connectedDev: (adapter?.devices.values ?? []).find(d => d.connected && d.address === pickBt)
        ?? (adapter?.devices.values ?? []).find(d => d.connected) ?? null
    // Wi-Fi tab centre: a connected network the user clicked (pickKey), else the one the Internet uses
    property string pickKey: ""
    readonly property string primaryKey: Network.primary ? (Network.primary.type === "ethernet" ? "lan:" + Network.primary.dev : Network.primary.conn) : ""
    readonly property var centreNet: netBase.find(i => i.key === pickKey && i.connected) ?? netBase.find(i => i.key === primaryKey) ?? null
    readonly property bool poweredOn: wifi ? Network.wifiEnabled : (adapter?.enabled ?? false)
    readonly property bool connected: wifi ? !!centreNet : !!connectedDev
    // hold the centre to disconnect what it shows (a cable too)
    readonly property bool canDisconnect: wifi ? !!centreNet : !!connectedDev
    readonly property bool scanning: wifi ? Network.scanning : (adapter?.discovering ?? false)
    readonly property string coreTitle: wifi
        ? (centreNet ? centreNet.label : (poweredOn ? I18n.tr("Chưa kết nối") : I18n.tr("Wi-Fi đang tắt")))
        : (connectedDev ? connectedDev.name : (poweredOn ? I18n.tr("Chưa kết nối") : I18n.tr("Bluetooth đang tắt")))
    readonly property string coreSub: wifi
        ? (centreNet ? (centreNet.key === primaryKey ? I18n.tr("Internet · ") : "") + (centreNet.lan ? I18n.tr("mạng dây") : centreNet.sub) : (scanning ? I18n.tr("Đang quét…") : ""))
        : (connectedDev?.batteryAvailable ? "Pin " + Math.round(connectedDev.battery * 100) + "%" : (scanning ? I18n.tr("Đang quét…") : ""))
    // Satellites. Wi-Fi tab: every cable (LAN) and every Wi-Fi network — the one the Internet goes
    // through too (the centre names it; its satellite is wired to it); Bluetooth: every device but
    // the centre one. `connected`: wired
    // to the centre and coloured (a cable plugged in, a Wi-Fi joined, a device connected).
    readonly property var netBase: {
        {
            const prim = Network.primary;
            const lan = Network.devices.filter(d => d.type === "ethernet").map(d => ({
                key: "lan:" + d.dev, label: d.conn || I18n.tr("Mạng dây"), sub: d === prim ? "Internet" : d.connected ? I18n.tr("đã nối") : d.dev, locked: false,
                data: d, lan: true, connected: d.connected, icon: "lan" }));
            const wl = !poweredOn ? [] : Network.networks.slice(0, 11).map(n => ({
                key: n.ssid, label: Nm.ssidShown(n.ssid, Rv.reveal).text, sub: n.signal + "%", locked: n.secure, data: n, lan: false,
                // live from the cards (nmcli monitor), not the scan list — which only changes on a rescan
                connected: Network.wifiSsid !== "" && n.ssid === Network.wifiSsid,
                icon: n.signal >= 75 ? "network_wifi" : n.signal >= 50 ? "network_wifi_3_bar" : n.signal >= 25 ? "network_wifi_2_bar" : "network_wifi_1_bar"
            }));
            return lan.concat(wl);
        }
    }
    readonly property var orbit: {
        if (wifi) return netBase.map(it => Object.assign({}, it, { picked: !!centreNet && it.key === centreNet.key }));
        if (!poweredOn) return [];
        return (adapter?.devices.values ?? []).filter(d => d !== connectedDev).sort((a, b) => (b.connected - a.connected) || (b.paired - a.paired)).slice(0, 12).map(d => ({
            key: d.address, label: d.name || d.address, sub: d.connected ? I18n.tr("đã kết nối") : d.paired ? "" : I18n.tr("mới"), locked: false, data: d,
            connected: d.connected,
            icon: (d.icon ?? "").includes("audio") || (d.icon ?? "").includes("headset") ? "headphones"
                : (d.icon ?? "").includes("mouse") ? "mouse" : (d.icon ?? "").includes("keyboard") ? "keyboard"
                : (d.icon ?? "").includes("phone") ? "smartphone" : "bluetooth"
        }));
    }
    property string askFor: ""     // SSID waiting for a password
    onAskForChanged: pw.text = ""   // never carry a typed password over to another network
    property real angle: 0

    function close(): void { ShellState.close(); }
    function activate(item: var): void {
        if (wifi) {
            // a connected one comes to the centre (to see it, or hold to disconnect it)
            if (item.connected) { pickKey = item.key; return; }
            if (item.lan) { Network.connectDevice(item.data.dev); return; }
            if (item.locked && Network.known.indexOf(item.key) < 0) askFor = item.key;
            else Network.connect(item.key, "");
        } else {
            const d = item.data;
            if (d.connected) { pickBt = d.address; return; }
            if (d.paired) d.connect(); else d.pair();
        }
    }
    function disconnectCore(): void {
        if (wifi) {
            if (centreNet?.lan) Network.disconnectDevice(centreNet.data.dev);
            else Network.disconnect();
            pickKey = "";
        }
        else if (connectedDev) { Sounds.play("disconnect"); connectedDev.disconnect(); }
    }
    function setPower(on: bool): void {
        if (wifi) Network.setWifi(on);
        else if (adapter) { Sounds.play(on ? "powerOn" : "powerOff"); adapter.enabled = on; }
    }

    onOpenChanged: {
        if (open) { askFor = ""; Sounds.play("swoosh"); if (wifi) Network.scan(); wake(); }
        else if (adapter?.discovering) adapter.discovering = false;
    }
    onModeChanged: { askFor = ""; selNode = null; pickKey = ""; pickBt = ""; if (open && wifi) Network.scan(); }

    layerNamespace: "sell-network"
    panelCard: card

    MouseArea { anchors.fill: parent; onClicked: win.close() }
    Shortcut { sequence: "Escape"; onActivated: win.askFor ? win.askFor = "" : win.close() }

    // Left open with nobody touching it (a Wi-Fi list looked at, then forgotten), the orbit and the links'
    // sparks rest after a while: they cost 2.8–4.6 % of the shell's CPU (audit 10 R5#4); a move over the
    // popup wakes them
    property bool lively: true
    function wake(): void { lively = true; restT.restart(); }
    Timer { id: restT; interval: 20000; running: win.open; onTriggered: win.lively = false }

    // Slow orbit; pauses while hovering the orbit area.
    NumberAnimation on angle {
        id: orbit
        from: 0
        to: Math.PI * 2
        readonly property int orbitPeriod: 90000
        duration: orbit.orbitPeriod
        loops: Animation.Infinite
        running: win.open && win.lively && !orbitHover.hovered && !audioHover.hovered && !Theme.calm
    }

    EdgePanel {
        id: card
        edges: win.place.edges
        from: win.place.from
        open: win.open
        padding: 0
        panelWidth: 600
        HoverHandler { onPointChanged: win.wake() }
        // sound: taller by its profile chips + slider, so its orbits are as large as Wi-Fi's
        panelHeight: Math.min(height, 680 + (win.audio ? profRow.height + profRow.anchors.bottomMargin + volRow.height + volRow.anchors.bottomMargin : 0))


        // Header
        RowLayout {
            id: header
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Theme.padding.large
            spacing: Theme.spacing.small

            Chip { text: "Wi-Fi"; icon: "wifi"; selected: win.wifi; onClicked: ShellState.networkMode = "wifi" }
            Chip { text: "Bluetooth"; icon: "bluetooth"; selected: win.mode === "bluetooth"; onClicked: ShellState.networkMode = "bluetooth" }
            Chip { text: I18n.tr("Âm thanh"); icon: "volume_up"; selected: win.audio; onClicked: ShellState.networkMode = "audio" }
            Item { Layout.fillWidth: true }
            Chip { visible: win.audio; text: I18n.tr("Bộ cân bằng âm") + (Equalizer.enabled ? " · " + Equalizer.preset : ""); icon: "equalizer"; selected: Equalizer.enabled; onClicked: { win.close(); ShellState.toggle("media", ""); } }
            IconButton { visible: win.audio; icon: "settings"; padding: 6; onClicked: { win.close(); ShellState.settingsPage = "Âm thanh"; ShellState.settingsOpen = true; } }
            IconButton {
                // connection details (6.18): IP, gateway, DNS, BSSID, band… in place of the footer hint
                visible: !win.audio && win.wifi && Network.connected
                icon: "info"
                toggled: win.showInfo
                tooltip: I18n.tr("Chi tiết kết nối")
                padding: 6
                onClicked: { win.showInfo = !win.showInfo; if (win.showInfo) { Network.loadDetails(); VpnExtra.readDevDns(); } }
            }
            IconButton {
                // share the Wi-Fi in use: QR code + its saved password (6.9)
                visible: win.wifi && Network.kind === "wifi" && Network.known.indexOf(Network.ssid) >= 0
                icon: "qr_code_2"
                tooltip: I18n.tr("Chia sẻ Wi-Fi (mã QR, mật khẩu)")
                padding: 6
                onClicked: Network.shareWifi(Network.ssid)
            }
            IconButton {
                visible: !win.audio
                icon: win.scanning ? "stop_circle" : "radar"
                tooltip: win.scanning ? I18n.tr("Dừng quét") : I18n.tr("Quét lại")
                padding: 6
                enabled: win.poweredOn
                onClicked: {
                    if (win.wifi) Network.scan();
                    else if (win.adapter) win.adapter.discovering = !win.adapter.discovering;
                }
            }
            StyledSwitch { visible: !win.audio; checked: win.poweredOn; onToggled: win.setPower(checked) }
        }

        // Orbit area
        Item {
            id: orbitArea
            visible: !win.audio
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: header.bottom
            anchors.bottom: dnsRow.visible ? dnsRow.top : footer.top
            readonly property real cx: width / 2
            readonly property real cy: height / 2
            // two circular rings like the sound tab (planets of 48 px, room below for their names);
            // the satellites shared out evenly, the inner ring first
            readonly property real rO: Orbit.ringRadius(width, height, 48, 40)
            readonly property real rI: rO * 0.6
            function posOf(i: int): var {
                const sl = Orbit.ringSlot(i, win.orbit.length);
                return Orbit.place(cx, cy, sl.ring === 0 ? rI : rO, sl.ring === 0 ? win.angle * 1.3 : -win.angle * 1.1 + 0.4, sl.index, sl.count);
            }

            HoverHandler { id: orbitHover }

            // the orbits: rings of dots
            Repeater {
                model: win.orbit.length > 1 ? [orbitArea.rO, orbitArea.rI] : win.orbit.length === 1 ? [orbitArea.rI] : []
                DottedRing { required property real modelData; anchors.centerIn: parent; radius: modelData }
            }
            // wires from the centre to what is connected (under every circle)
            OrbitLinks {
                anchors.fill: parent
                z: -1
                cr: core.width / 2
                running: win.open && win.lively && !win.audio
                // the centre's own network: the "picked" colour; other live connections: the "active" one
                links: win.orbit.map((it, i) => it.connected || it.picked ? Object.assign({ r: 24, picked: it.picked === true }, orbitArea.posOf(i)) : null).filter(x => x)
            }

            // Scanning pulses
            Repeater {
                model: 2
                Rectangle {
                    required property int index
                    anchors.centerIn: core
                    width: core.width
                    height: width
                    radius: width / 2
                    color: "transparent"
                    border.width: 2
                    border.color: Theme.colors.m3primary
                    opacity: 0
                    visible: win.scanning
                    SequentialAnimation on scale {
                        id: pulseScale
                        readonly property int pulsePeriod: 1800
                        running: win.scanning && win.open && !Theme.calm
                        loops: Animation.Infinite
                        PauseAnimation { duration: index * 900 }
                        ParallelAnimation {
                            NumberAnimation { from: 1; to: 2.1; duration: pulseScale.pulsePeriod; easing.type: Easing.OutCubic }
                        }
                    }
                    SequentialAnimation on opacity {
                        id: pulseFade
                        readonly property int pulsePeriod: 1800
                        running: win.scanning && win.open && !Theme.calm
                        loops: Animation.Infinite
                        PauseAnimation { duration: index * 900 }
                        NumberAnimation { from: 0.55; to: 0; duration: pulseFade.pulsePeriod; easing.type: Easing.OutCubic }
                    }
                }
            }

            // Orbiting items
            Repeater {
                model: ScriptModel { objectProp: "key"; values: win.orbit }

                Planet {
                    required property var modelData
                    required property int index
                    readonly property var p: orbitArea.posOf(index)
                    x: p.x - width / 2
                    y: p.y - height / 2
                    depth: p.depth
                    size: 48
                    running: win.open && win.lively
                    selected: modelData.picked === true
                    connected: modelData.connected === true && modelData.picked !== true
                    icon: modelData.icon
                    label: modelData.label
                    sub: modelData.sub
                    locked: modelData.locked
                    busy: win.wifi && Network.connecting === modelData.key
                    onActivated: win.activate(modelData)
                }
            }

            // Core
            Item {
                id: core
                anchors.centerIn: parent
                // bigger while a password is typed in it (room for the field)
                width: win.askFor !== "" ? 250 : 118
                height: width
                z: 5
                Behavior on width { Anim { kind: "spatial" } }

                property real fill: 0

                // its edge: a flowing, semi-transparent wave instead of a hard border
                WaveRing {
                    anchors.centerIn: parent
                    width: parent.width + 34; height: width
                    radius: parent.width / 2 + 7
                    amplitude: win.connected ? 4 : 2
                    color: win.connected ? Theme.colors.m3primary : Theme.colors.m3outline
                    running: win.open && win.lively
                }
                StyledRect {
                    anchors.fill: parent
                    radius: width / 2
                    color: win.connected ? Theme.colors.m3primaryContainer : Theme.tint(Theme.colors.m3surfaceContainerHighest)
                }
                // Hold-to-disconnect fill (radial)
                Rectangle {
                    anchors.centerIn: parent
                    width: parent.width
                    height: width
                    radius: width / 2
                    color: Theme.colors.m3error
                    scale: core.fill
                    opacity: 0.85
                }

                ColumnLayout {
                    anchors.centerIn: parent
                    width: parent.width - 14
                    spacing: 2
                    visible: win.askFor === ""

                    MaterialIcon {
                        Layout.alignment: Qt.AlignHCenter
                        icon: core.fill > 0 ? "link_off" : win.wifi ? (win.centreNet ? win.centreNet.icon : "wifi_off") : (win.connectedDev ? "bluetooth_connected" : "bluetooth")
                        fill: 1
                        font.pixelSize: 40
                        color: core.fill > 0.5 ? Theme.colors.m3onError : win.connected ? Theme.colors.m3onPrimaryContainer : Theme.colors.m3onSurfaceVariant
                    }
                    StyledText {
                        Layout.fillWidth: true
                        horizontalAlignment: Text.AlignHCenter
                        text: win.coreTitle
                        font.weight: Font.DemiBold
                        color: core.fill > 0.5 ? Theme.colors.m3onError : Theme.colors.m3onSurface
                    }
                    StyledText {
                        Layout.fillWidth: true
                        horizontalAlignment: Text.AlignHCenter
                        visible: text !== ""
                        text: core.fill > 0 ? I18n.tr("Giữ để ngắt…") : win.coreSub
                        size: "small"
                        color: core.fill > 0.5 ? Theme.colors.m3onError : Theme.colors.m3onSurfaceVariant
                    }
                }

                // Password entry inside the core
                ColumnLayout {
                    anchors.centerIn: parent
                    width: parent.width - 56
                    visible: win.askFor !== ""
                    spacing: Theme.spacing.normal
                    StyledText {
                        readonly property var shown: Nm.ssidShown(win.askFor, Rv.reveal)
                        Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.Wrap
                        // (a name with hidden characters: shown with them, and said so — audit 11 R1#3)
                        text: shown.text + (shown.hidden ? " · " + I18n.tr("tên có ký tự ẩn") : ""); size: "small"; font.weight: Font.DemiBold
                        color: shown.hidden ? Theme.colors.m3error : Theme.colors.m3onSurface
                    }
                    InputPill {
                        id: pw
                        Layout.fillWidth: true
                        implicitHeight: 42
                        color: Theme.colors.m3surface
                        border.width: 2
                        border.color: Theme.colors.m3primary
                        password: true
                        fontSize: Theme.fontSize.normal
                        sidePadding: Theme.padding.normal
                        field.focus: win.askFor !== ""
                        onAccepted: { Network.connect(win.askFor, pw.text); pw.text = ""; win.askFor = ""; }
                    }
                    StyledText { Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter; text: I18n.tr("Enter · Esc huỷ"); size: "small"; color: Theme.colors.m3outline }
                }

                MouseArea {
                    anchors.fill: parent
                    enabled: win.canDisconnect && win.askFor === ""
                    hoverEnabled: true
                    cursorShape: enabled ? Qt.PointingHandCursor : Qt.ArrowCursor
                    onPressed: holdAnim.restart()
                    onContainsMouseChanged: if (pressed && !containsMouse) { holdAnim.stop(); releaseAnim.restart(); }
                    onReleased: { holdAnim.stop(); releaseAnim.restart(); }
                    onCanceled: { holdAnim.stop(); releaseAnim.restart(); }
                }
                NumberAnimation {
                    id: holdAnim
                    // hold-to-disconnect gesture: its length is a safety delay, not motion, so it ignores animScale
                    readonly property int holdMs: 900
                    target: core; property: "fill"; to: 1; duration: holdAnim.holdMs; easing.type: Easing.InQuad
                    onFinished: { win.disconnectCore(); core.fill = 0; }
                }
                NumberAnimation { id: releaseAnim; target: core; property: "fill"; to: 0; duration: Math.round(250 * Theme.animScale) }
            }

            StyledText {
                anchors.horizontalCenter: parent.horizontalCenter
                anchors.bottom: parent.bottom
                visible: win.poweredOn && win.orbit.length === 0 && !win.scanning
                text: win.wifi ? I18n.tr("Không thấy mạng nào — bấm quét") : I18n.tr("Không có thiết bị — bấm quét")
                color: Theme.colors.m3onSurfaceVariant
                size: "small"
            }
        }

        // ── sound: devices (inner orbit) and apps (outer orbit, turning the other way) ──
        Item {
            id: audioArea
            visible: win.audio
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: header.bottom
            anchors.bottom: profRow.top
            readonly property real cx: width / 2
            readonly property real cy: height / 2
            // two circular rings: devices inside, apps playing outside
            // the same rings as Wi-Fi / Bluetooth (the panel grows for the rows below, not the rings)
            readonly property real rO: Orbit.ringRadius(width, height, 48, 40)
            readonly property real rI: rO * 0.6

            HoverHandler { id: audioHover }

            Repeater {
                model: Orbit.usedRings([[audioArea.rO, win.appOrbit.length], [audioArea.rI, win.devOrbit.length]])
                DottedRing { required property real modelData; anchors.centerIn: parent; radius: modelData }
            }
            // wires: to the default devices (active), the apps playing and what the slider sets (picked)
            OrbitLinks {
                anchors.fill: parent
                z: -1
                cr: aCore.width / 2
                running: win.open && win.lively && win.audio
                links: win.devOrbit.map((it, i) => win.isDefault(it.node) || win.sel === it.node
                        ? Object.assign({ r: 24, picked: win.sel === it.node }, Orbit.place(audioArea.cx, audioArea.cy, audioArea.rI, win.angle * 1.3, i, win.devOrbit.length)) : null)
                    .concat(win.appOrbit.map((it, i) => win.sel === it.node || Audio.isPlaying(it.node)
                        ? Object.assign({ r: 24, picked: win.sel === it.node, color: Theme.colors.m3secondary }, Orbit.place(audioArea.cx, audioArea.cy, audioArea.rO, -win.angle * 1.1 + 0.4, i, win.appOrbit.length)) : null))
                    .filter(x => x)
            }
            // devices
            Repeater {
                model: ScriptModel { objectProp: "key"; values: win.audio ? win.devOrbit : [] }
                Planet {
                    required property var modelData
                    required property int index
                    readonly property var p: Orbit.place(audioArea.cx, audioArea.cy, audioArea.rI, win.angle * 1.3, index, win.devOrbit.length)
                    x: p.x - width / 2
                    y: p.y - height / 2
                    depth: p.depth
                    size: 48
                    running: win.open && win.lively
                    icon: win.devIcon(modelData.node)
                    label: win.devLabel(modelData.node)
                    selected: win.sel === modelData.node
                    marked: win.isDefault(modelData.node)
                    connected: win.isDefault(modelData.node)
                    holdable: true
                    onActivated: win.selNode = modelData.node
                    onHeld: { win.makeDefault(modelData.node); win.selNode = modelData.node; }
                }
            }
            // apps playing
            Repeater {
                model: ScriptModel { objectProp: "key"; values: win.audio ? win.appOrbit : [] }
                Planet {
                    required property var modelData
                    required property int index
                    readonly property var app: Audio.streamApp(modelData.node)
                    readonly property var p: Orbit.place(audioArea.cx, audioArea.cy, audioArea.rO, -win.angle * 1.1 + 0.4, index, win.appOrbit.length)
                    x: p.x - width / 2
                    y: p.y - height / 2
                    depth: p.depth
                    size: 48
                    running: win.open && win.lively
                    icon: "graphic_eq"
                    image: app.image
                    label: app.name
                    sub: Math.round((modelData.node.audio?.volume ?? 0) * 100) + "%"
                    selected: win.sel === modelData.node
                    // playing (a link Active): a wire to the core, the secondary colours (devices: tertiary)
                    connected: Audio.isPlaying(modelData.node)
                    connectedColor: Theme.colors.m3secondary
                    connectedContainer: Theme.colors.m3secondaryContainer
                    connectedContent: Theme.colors.m3onSecondaryContainer
                    onActivated: win.selNode = modelData.node
                }
            }
            // the core: what the slider sets
            Item {
                id: aCore
                anchors.centerIn: parent
                width: 112; height: width
                z: 5
                readonly property bool muted: win.sel?.audio?.muted ?? false
                WaveRing {
                    anchors.centerIn: parent
                    width: parent.width + 34; height: width
                    radius: parent.width / 2 + 7
                    amplitude: aCore.muted ? 1.5 : 2 + 4 * (win.sel?.audio?.volume ?? 0)
                    color: aCore.muted ? Theme.colors.m3outline : Theme.colors.m3primary
                    running: win.open && win.lively && win.audio
                }
                StyledRect {
                    anchors.fill: parent
                    radius: width / 2
                    color: aCore.muted ? Theme.tint(Theme.colors.m3surfaceContainerHighest) : Theme.colors.m3primaryContainer
                }
                ColumnLayout {
                    anchors.centerIn: parent
                    width: parent.width - 22
                    spacing: 0
                    IconImage { Layout.alignment: Qt.AlignHCenter; visible: !!win.selApp?.image; source: win.selApp?.image ?? ""; implicitSize: 30 }
                    MaterialIcon {
                        Layout.alignment: Qt.AlignHCenter
                        visible: !win.selApp?.image
                        // muted: the off-icon of what it is (mic, app, speaker); else its own icon
                        icon: aCore.muted ? (win.selIsApp ? "music_off" : !win.sel?.isSink ? "mic_off" : "volume_off") : win.selIsApp ? "graphic_eq" : win.devIcon(win.sel)
                        fill: 1; font.pixelSize: 30
                        color: aCore.muted ? Theme.colors.m3onSurfaceVariant : Theme.colors.m3onPrimaryContainer
                    }
                    StyledText {
                        Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter
                        text: win.selIsApp ? (win.selApp?.name ?? "") : win.devLabel(win.sel)
                        size: "small"; font.weight: Font.DemiBold; elide: Text.ElideRight; maximumLineCount: 2; wrapMode: Text.Wrap
                    }
                    StyledText {
                        Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter
                        text: aCore.muted ? I18n.tr("Tắt tiếng") : Math.round((win.sel?.audio?.volume ?? 0) * 100) + "%"
                        size: "small"; color: Theme.colors.m3onSurfaceVariant
                    }
                }
                // click: mute / unmute what the core shows
                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: if (win.sel?.audio) win.sel.audio.muted = !win.sel.audio.muted
                }
            }
        }
        // the shown device's card profiles, one chip each (the active one filled); wraps onto more
        // lines, a long name elided (full name as a tooltip)
        Flow {
            id: profRow
            visible: win.audio && (win.selProfiles.list.length > 0 || win.codecs.list.length > 0)
            height: visible ? implicitHeight : 0
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.bottom: volRow.top
            anchors.leftMargin: Theme.padding.large * 2
            anchors.rightMargin: Theme.padding.large * 2
            anchors.bottomMargin: visible ? Theme.spacing.small : 0
            spacing: Theme.spacing.small
            Repeater {
                model: win.selProfiles.list
                Chip {
                    required property var modelData
                    maxWidth: profRow.width
                    text: modelData.label
                    icon: /headset|hfp|hsp/i.test(modelData.name) ? "headset_mic" : /a2dp/i.test(modelData.name) ? "headphones" : ""
                    selected: modelData.name === win.selProfiles.active
                    onClicked: win.setProfile(modelData.name)
                }
            }
            Repeater {
                model: win.codecs.list
                Chip {
                    required property var modelData
                    text: modelData.label
                    icon: "graphic_eq"
                    tooltip: I18n.tr("Codec Bluetooth")
                    selected: modelData.name === win.codecs.current
                    enabled: !codecSet.running
                    onClicked: win.setCodec(modelData.name)
                }
            }
        }
        // the one volume slider: for what the core shows
        RowLayout {
            id: volRow
            visible: win.audio
            height: win.audio ? implicitHeight : 0
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.bottom: footer.top
            anchors.leftMargin: Theme.padding.large * 2
            anchors.rightMargin: Theme.padding.large * 2
            anchors.bottomMargin: Theme.spacing.small
            spacing: Theme.spacing.normal
            // click: mute / unmute what the slider sets; the icon follows it (speaker, mic or app)
            MaterialIcon {
                readonly property bool mic: !win.selIsApp && !!win.sel && !win.sel.isSink
                icon: mic ? (aCore.muted ? "mic_off" : "mic") : win.selIsApp ? (aCore.muted ? "music_off" : "music_note") : (aCore.muted ? "volume_off" : "volume_up")
                fill: 1
                color: aCore.muted ? Theme.colors.m3outline : Theme.colors.m3primary
                font.pixelSize: Theme.fontSize.larger
                MouseArea {
                    anchors.fill: parent
                    anchors.margins: -6
                    cursorShape: Qt.PointingHandCursor
                    onClicked: if (win.sel?.audio) { Sounds.play("click"); win.sel.audio.muted = !win.sel.audio.muted; }
                }
            }
            StyledSlider {
                Layout.fillWidth: true
                implicitHeight: 22
                from: 0; to: 1
                value: win.sel?.audio?.volume ?? 0
                onMoved: {
                    if (!win.sel?.audio) return;
                    win.sel.audio.muted = false; win.sel.audio.volume = value;
                    // the level in the OSD at the screen edge too, as every volume slider does
                    ShellState.osdLevel(win.selIsApp ? "graphic_eq" : win.devIcon(win.sel), win.selApp?.image ?? "", win.selIsApp ? (win.selApp?.name ?? "") : win.devLabel(win.sel), value);
                }
            }
            StyledText { text: Math.round((win.sel?.audio?.volume ?? 0) * 100) + "%"; size: "small"; Layout.preferredWidth: 40; horizontalAlignment: Text.AlignRight }
        }

        // 6.101: quick DNS for the connection in use, with the connection details (lib/vpnextra.js DNS_PRESETS)
        Flow {
            id: dnsRow
            visible: win.showInfo && win.wifi && Network.connected && (VpnExtra.dnsGlobalMode || VpnExtra.dnsDev !== "")
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.bottom: footer.top
            anchors.leftMargin: Theme.padding.large * 2
            anchors.rightMargin: Theme.padding.large * 2
            anchors.bottomMargin: Theme.spacing.small
            spacing: Theme.spacing.small
            MaterialIcon { icon: "dns"; color: Theme.colors.m3primary; height: 34; verticalAlignment: Text.AlignVCenter }
            Repeater {
                model: V.DNS_PRESETS.concat(VpnExtra.dnsCustom ? [Object.assign({ servers: VpnExtra.dnsCustom }, V.DNS_CUSTOM)] : [])
                Chip {
                    required property var modelData
                    text: I18n.tr(modelData.label)
                    tooltip: modelData.servers || I18n.tr("Máy chủ DNS mạng cấp")
                    selected: VpnExtra.dnsChoice === modelData.id
                    enabled: !VpnExtra.dnsBusy
                    onClicked: { const e = VpnExtra.switchDns(modelData.id); if (e) VpnExtra.dnsError = e; }
                }
            }
            StyledText {
                visible: VpnExtra.dnsChoice === "other" || VpnExtra.dnsError !== "" || VpnExtra.dnsNotApplied
                height: 34; verticalAlignment: Text.AlignVCenter
                size: "small"
                color: VpnExtra.dnsError ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
                text: VpnExtra.dnsError || VpnExtra.dnsShown
            }
        }

        // Footer
        StyledText {
            id: footer
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.bottom: parent.bottom
            anchors.margins: Theme.padding.large
            horizontalAlignment: Text.AlignHCenter
            wrapMode: Text.Wrap
            text: win.showInfo && win.wifi && Network.connected ? Network.detailLines.map(l => l[0] + ": " + l[1]).join("\n")
                : win.audio ? I18n.tr("Bấm thiết bị/ứng dụng để chỉnh âm lượng · giữ thiết bị để dùng làm mặc định · bấm vòng giữa để tắt tiếng")
                : win.wifi && Network.lastError ? Network.lastError : (win.canDisconnect ? I18n.tr("Bấm mạng/thiết bị đang nối để đưa vào giữa · giữ vòng giữa để ngắt · bấm thẻ khác để kết nối") : I18n.tr("Bấm một thẻ để kết nối"))
            color: win.wifi && Network.lastError ? Theme.colors.m3error : Theme.colors.m3outline
            size: "small"
        }
    }
}
