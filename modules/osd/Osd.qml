import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import Quickshell.Widgets
import Quickshell.Wayland._BackgroundEffect
import Quickshell.Services.SystemTray
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/osd.js" as O
import "../../lib/proc.js" as Proc
import "../../lib/audiodev.js" as AD

PanelWindow {
    id: win

    property bool shown: false
    property bool armed: false
    property string kind: "volume"
    property bool lockOn: false
    readonly property bool atTop: Config.get("osd.position", "bottom") === "top"
    readonly property bool textKind: ["caps", "num", "layout", "mic", "im", "output", "toggle", "dpi"].includes(kind)
    function pop(k: string): void {
        if (O.LOGGED.includes(k)) console.info("[sell] osd:", k, k === "im" ? O.imLabel(lastIm) + " -> " + O.imLabel(imNow) : k === "layout" ? lastLayout + " -> " + layoutNow : lockOn ? "on" : "off");
        if (!Config.get("osd.enabled", true)) return;
        kind = k;
        shown = true;
        hide.restart();
    }
    property string brightnessOutput: ""
    readonly property string focusedOutput: Niri.focusedOutput ?? ""
    property string pinnedOutput: ""
    onFocusedOutputChanged: if (!visible) pinnedOutput = focusedOutput
    onVisibleChanged: if (!visible) pinnedOutput = focusedOutput

    function trigger(): void {
        if (!armed || !Config.get("osd.enabled", true)) return;
        kind = "volume";
        shown = true;
        hide.restart();
    }

    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || focusedOutput)) ?? Quickshell.screens[0]
    visible: shown || card.shown
    color: "transparent"
    WlrLayershell.namespace: "sell-osd"
    WlrLayershell.layer: Niri.fullscreen ? WlrLayer.Overlay : WlrLayer.Top
    exclusionMode: ExclusionMode.Ignore
    BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? cardBlur : null
    Region {
        id: cardBlur
        Region { regions: [card.blurShape] }
    }
    mask: Region {}

    anchors {
        bottom: !win.atTop
        top: win.atTop
        left: true
        right: true
    }
    margins.bottom: win.atTop ? 0 : Theme.insetsFor(screen ? screen.name : "").bottom
    implicitHeight: 56 + (atTop ? Theme.attachFor(screen ? screen.name : "").top + Theme.clearanceFor(screen ? screen.name : "").top : 0)

    Timer {
        id: arm
        interval: 1500
        running: Audio.ready
        onTriggered: win.armed = true
    }
    Connections {
        target: Audio
        function onSinkChanged() {
            win.armed = false;
            arm.restart();
        }
    }
    property bool outputArmed: false
    property string lastOutput: ""
    Timer { interval: 3000; running: Audio.ready; onTriggered: { win.lastOutput = Audio.outputLabel; win.outputArmed = true; } }
    Connections {
        target: Audio
        function onOutputLabelChanged() {
            const now = Audio.outputLabel;
            if (AD.outputChanged(win.outputArmed, win.lastOutput, now)) win.pop("output");
            if (now) win.lastOutput = now;
        }
    }
    Timer {
        id: hide
        interval: Config.get("osd.timeout", 1500)
        onTriggered: win.shown = false
    }
    Connections {
        target: Brightness
        function onChanged(output) {
            if (!Config.get("osd.enabled", true)) return;
            win.kind = "brightness";
            win.brightnessOutput = output;
            win.shown = true;
            hide.restart();
        }
    }
    Connections {
        target: Audio
        function onVolumeChanged() { win.trigger(); }
        function onMutedChanged() { win.trigger(); }
        function onMicMutedChanged() { if (win.armed && Config.get("osd.mic", true)) win.pop("mic"); }
    }
    property string levelIcon: ""
    property string levelImage: ""
    property string levelLabel: ""
    property real levelValue: 0
    Connections {
        target: ShellState
        function onOsdLevel(icon, image, label, value) {
            win.levelIcon = icon; win.levelImage = image; win.levelLabel = label; win.levelValue = value;
            win.pop("level");
        }
        function onOsdText(icon, label, value) {
            win.tInfo = { icon: icon, label: label, value: value, on: true };
            win.pop("toggle");
        }
    }
    Connections {
        target: Locks
        function onToggled(key, on) {
            if (!Config.get("osd.locks", true)) return;
            win.lockOn = on;
            win.pop(key);
        }
    }
    Connections {
        target: MouseDpi
        function onChanged() { if (Config.get("osd.mouseDpi", true)) win.pop("dpi"); }
    }
    property bool togglesArmed: false
    Timer { interval: 3000; running: !win.togglesArmed; onTriggered: win.togglesArmed = true }
    property var tInfo: null
    function popToggle(k: string, v: var): void {
        if (!togglesArmed || !O.toggles(Config.get("osd.toggles", ({})))[k]) return;
        const info = O.toggleInfo(k, v, k === "dnd" ? Notifs.dndFrom : "");
        if (!info || info.value === "") return;
        tInfo = info;
        pop("toggle");
    }
    readonly property bool touchpadOff: (NiriConf.inputCfg?.touchpad?.off ?? false) === true
    onTouchpadOffChanged: popToggle("touchpad", touchpadOff)
    readonly property bool dndOn: Notifs.dnd
    onDndOnChanged: popToggle("dnd", dndOn)
    readonly property bool caffeineOn: Idle.caffeine
    onCaffeineOnChanged: popToggle("caffeine", caffeineOn)
    readonly property bool airplaneOn: Airplane.active
    onAirplaneOnChanged: popToggle("airplane", airplaneOn)
    readonly property string powerNow: PowerProfile.current
    onPowerNowChanged: popToggle("power", powerNow)
    readonly property var wsNow: (Niri.workspaces ?? []).find(w => w.is_focused) ?? null
    readonly property string wsKey: wsNow ? wsNow.output + "/" + wsNow.idx : ""
    onWsKeyChanged: if (wsNow) popToggle("workspace", { idx: wsNow.idx, name: wsNow.name })

    property string lastLayout: ""
    readonly property string layoutNow: Niri.keyboardLayout
    onLayoutNowChanged: {
        if (lastLayout !== "" && layoutNow !== "" && layoutNow !== lastLayout && Config.get("osd.layout", true)) pop("layout");
        if (layoutNow !== "") lastLayout = layoutNow;
    }

    readonly property var fcitx: SystemTray.items.values.find(i => i.id === "Fcitx") ?? null
    readonly property string imTitle: fcitx?.tooltipTitle ?? ""
    property string imNow: ""
    property string lastIm: ""
    property real focusAt: 0
    readonly property var focusedWin: Niri.focusedWindow?.id ?? -1
    onFocusedWinChanged: focusAt = Date.now()
    property real imAt: 0
    onImTitleChanged: askIm()
    function askIm(): void {
        if (O.imLabel(imTitle) === "") return;
        imAt = Date.now();
        imAsk.again = imAsk.running;
        if (!imAsk.again) imAsk.running = true;
    }
    function imAnswered(text: string): void {
        const name = O.imName(text);
        if (name === "") return;
        imNow = name;
        if (O.imChanged(lastIm, imNow) && Config.get("osd.inputMethod", true) && imAt - focusAt > 500) pop("im");
        lastIm = imNow;
    }
    Process {
        id: imAsk
        property bool again: false
        command: Proc.run(["sh", "-c", O.IM_SH])
        stdout: StdioCollector { id: imText }
        onExited: if (again) Qt.callLater(win.askIm); else win.imAnswered(imText.text)
    }

    EdgePanel {
        id: card
        edges: [win.atTop ? "top" : "bottom"]
        useInsets: win.atTop
        open: win.shown
        padding: 0
        panelWidth: 340
        panelHeight: 56

        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: Theme.padding.large
            anchors.rightMargin: Theme.padding.large
            spacing: Theme.spacing.normal

            IconImage {
                visible: win.kind === "level" && win.levelImage !== ""
                implicitSize: 22
                source: win.levelImage
            }
            MaterialIcon {
                visible: !(win.kind === "level" && win.levelImage !== "")
                icon: win.kind === "level" ? win.levelIcon : win.kind === "toggle" ? (win.tInfo?.icon ?? "") : ({ brightness: "brightness_6", caps: "keyboard_capslock", num: "dialpad", layout: "language", im: "translate", dpi: "mouse", output: /bluez|headset|headphone|usb/i.test(Audio.outputName) ? "headphones" : "speaker",
                         mic: Audio.micMuted ? "mic_off" : "mic" })[win.kind] ?? Audio.icon()
                fill: win.textKind && ((win.kind === "toggle" && (win.tInfo?.on ?? false)) || win.kind === "layout" || win.kind === "im" || win.kind === "output" || win.kind === "dpi" || win.lockOn || (win.kind === "mic" && !Audio.micMuted)) ? 1 : 0
                fallback: Audio.muted ? "󰝟" : "󰕾"
                color: win.textKind && win.kind !== "layout" && win.kind !== "im" && win.kind !== "output" && win.kind !== "dpi"
                       && !(win.kind === "toggle" ? (win.tInfo?.on ?? false) : win.kind === "mic" ? !Audio.micMuted : win.lockOn) ? Theme.colors.m3onSurfaceVariant : Theme.colors.m3primary
            }
            StyledText {
                visible: win.textKind
                Layout.fillWidth: true
                text: win.kind === "caps" ? "Caps Lock" : win.kind === "num" ? "Num Lock" : win.kind === "mic" ? I18n.tr("Micro") : win.kind === "layout" ? I18n.tr("Bàn phím") : win.kind === "im" ? I18n.tr("Bộ gõ") : win.kind === "output" ? I18n.tr("Đầu ra") : win.kind === "dpi" ? I18n.tr("Tốc độ rê chuột") : win.kind === "toggle" ? I18n.tr(win.tInfo?.label ?? "") : ""
                font.weight: Font.DemiBold
            }
            StyledRect {
                visible: !win.textKind
                Layout.fillWidth: true
                implicitHeight: 10
                radius: Theme.rounding.full
                color: Theme.tint(Theme.colors.m3secondaryContainer)

                StyledRect {
                    height: parent.height
                    width: parent.width * (win.kind === "level" ? Math.max(0, Math.min(1, win.levelValue))
                                         : win.kind === "brightness" ? Math.max(0, Brightness.get(win.brightnessOutput)) / 100
                                         : (Audio.muted ? 0 : Math.min(1, Audio.volume)))
                    radius: Theme.rounding.full
                    color: Theme.colors.m3primary
                    Behavior on width { Anim { kind: "fastSpatial" } }
                }
            }
            StyledText {
                Layout.preferredWidth: win.textKind ? -1 : 40
                Layout.maximumWidth: 280
                elide: Text.ElideRight
                horizontalAlignment: Text.AlignRight
                color: win.textKind ? Theme.colors.m3primary : Theme.colors.m3onSurface
                text: win.kind === "caps" || win.kind === "num" ? (win.lockOn ? I18n.tr("Bật") : I18n.tr("Tắt"))
                    : win.kind === "mic" ? (Audio.micMuted ? I18n.tr("Tắt tiếng") : I18n.tr("Bật"))
                    : win.kind === "layout" ? Niri.keyboardLayout
                    : win.kind === "im" ? O.imLabel(win.imNow)
                    : win.kind === "output" ? Audio.outputLabel
                    : win.kind === "dpi" ? MouseDpi.last.now + " DPI"
                    : win.kind === "toggle" ? (win.tInfo?.label === "Workspace" ? win.tInfo.value : [win.tInfo?.value, win.tInfo?.from].filter(x => x).map(x => I18n.tr(x)).join(" · "))
                    : win.kind === "level" ? Math.round(win.levelValue * 100) + "%"
                    : win.kind === "brightness" ? Math.round(Brightness.get(win.brightnessOutput)) + "%"
                    : Audio.muted ? I18n.tr("Tắt") : Math.round(Audio.volume * 100) + "%"
                font.weight: Font.DemiBold
            }
        }
    }
}
