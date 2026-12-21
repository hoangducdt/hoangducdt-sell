import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services as Svc
import qs.components
import "../../lib/bardrawer.js" as BD
import "../../lib/island.js" as Isl

Item {
    id: root

    required property string screenName
    property bool framed: false
    property bool vertical: false
    property bool revealed: true
    readonly property bool separate: Theme.bar.separatePills && !framed
    readonly property bool attached: separate && Theme.bar.attached
    readonly property string edge: Theme.barEdgeFor(screenName)
    readonly property var groups: Config.forScreen("bar", screenName, "modules", ({}))
    readonly property string islandShape: Isl.shapeOf(Config.forScreen("bar", screenName, "island", "off"),
        { vertical: vertical, framed: framed, separate: separate, styleAttached: Theme.bar.attached })
    property real edgeGap: 0

    readonly property var registry: ({
        actions: actionsC, workspaces: workspacesC, focus: focusC, taskbar: taskbarC, clock: clockC, visualiser: visualiserC, media: mediaC, tray: trayC,
        network: networkC, bluetooth: bluetoothC, volume: volumeC, keyboard: keyboardC, locks: locksC, record: recordC, weather: weatherC, sysmon: sysmonC, battery: batteryC, settings: settingsC, control: controlC, power: powerC, notifs: notifsC, trash: trashC, theme: themeC, osk: oskC, winctl: winctlC, aiusage: aiusageC, github: githubC,
        "slider-volume": sliderC, "slider-mic": sliderC, "slider-brightness": sliderC, "slider-kbd": sliderC
    })

    Pill {
        visible: !root.separate && !root.framed
        anchors.fill: parent
        radius: Theme.bar.floating ? Theme.rounding.large : 0
        color: Theme.layer(Theme.colors.m3surface, 0)
    }

    component Group: Pill {
        id: group

        property string namesKey: "[]"
        readonly property var names: JSON.parse(namesKey)
        property string side: ""
        readonly property bool att: side === "center" && root.islandShape !== "" ? root.islandShape === "attached" : root.attached
        readonly property bool merged: root.separate && visible && Svc.ShellState.groupMerged(root.screenName, gx0, gx0 + width)
        property real gx0: 0
        function report(): void {
            if (!visible || width <= 0 || root.vertical) { Svc.ShellState.setBarGroup(root.screenName + "|" + side, null); return; }
            gx0 = mapToItem(null, 0, 0).x;
            Svc.ShellState.setBarGroup(root.screenName + "|" + side, { screen: root.screenName, x0: gx0, x1: gx0 + width });
        }
        onXChanged: Qt.callLater(report)
        onYChanged: Qt.callLater(report)
        onWidthChanged: Qt.callLater(report)
        onVisibleChanged: Qt.callLater(report)
        Component.onCompleted: Qt.callLater(report)
        Component.onDestruction: Svc.ShellState.setBarGroup(root.screenName + "|" + side, null)
        Behavior on color { enabled: Theme.animScale > 0; ColorAnimation { duration: Math.round(180 * Theme.animScale) } }
        readonly property int shownCount: { let n = 0; for (let i = 0; i < mods.count; i++) if (mods.itemAt(i)?.want) n++; return n; }
        visible: names.length > 0 && shownCount > 0
        width: root.vertical ? parent.width : rowLen
        readonly property real stackLen: row.implicitHeight + hPadding * 2
        readonly property real rowLen: row.implicitWidth + hPadding * 2
        property real contentOpacity: 1
        height: root.vertical ? stackLen : parent.height
        color: root.separate && !merged ? Theme.layer(Theme.colors.m3surface, 0) : "transparent"

        readonly property real ir: Math.min(Theme.rounding.large, (root.vertical ? width : height) / 2)
        radius: att ? ir : Theme.rounding.full
        readonly property bool atStart: (root.vertical ? y : x) <= 0.5
        readonly property bool atEnd: (root.vertical ? y + height : x + width) >= (root.vertical ? root.height : root.width) - 0.5
        readonly property bool sq: att
        topLeftRadius: sq && (root.edge === "top" || root.edge === "left" || (root.edge === "bottom" && atStart) || (root.edge === "right" && atStart)) ? 0 : radius
        topRightRadius: sq && (root.edge === "top" || root.edge === "right" || (root.edge === "bottom" && atEnd) || (root.edge === "left" && atStart)) ? 0 : radius
        bottomLeftRadius: sq && (root.edge === "bottom" || root.edge === "left" || (root.edge === "top" && atStart) || (root.edge === "right" && atEnd)) ? 0 : radius
        bottomRightRadius: sq && (root.edge === "bottom" || root.edge === "right" || (root.edge === "top" && atEnd) || (root.edge === "left" && atEnd)) ? 0 : radius
        readonly property var fillets: {
            const out = [];
            for (const rp of [sideFillets, innerFillets])
                for (let i = 0; i < rp.count; i++) { const f = rp.itemAt(i); if (f && f.visible) out.push(f); }
            return out;
        }
        Repeater {
            id: sideFillets
            model: group.att ? [false, true].filter(e => e ? group.atEnd : group.atStart) : []
            Fillet {
                required property bool modelData
                readonly property bool v: root.vertical
                visible: !group.merged && root.revealed
                r: group.ir * 0.8
                color: Theme.layer(Theme.colors.m3surface, 0)
                edge: v ? (modelData ? "bottom" : "top") : (modelData ? "right" : "left")
                after: v ? root.edge === "left" : root.edge === "top"
                x: v ? (root.edge === "left" ? group.width : -r) : (modelData ? group.width - r : 0)
                y: v ? (modelData ? group.height - r : 0) : (root.edge === "top" ? group.height : -r)
            }
        }
        Repeater {
            id: innerFillets
            model: group.att ? [false, true] : []
            Fillet {
                required property bool modelData
                visible: !group.merged && !(modelData ? group.atEnd : group.atStart)
                edge: root.edge
                after: modelData
                r: group.ir * 0.8
                color: Theme.layer(Theme.colors.m3surface, 0)
                x: root.vertical ? (root.edge === "left" ? 0 : group.width - r) : (after ? group.width : -r)
                y: root.vertical ? (after ? group.height : -r) : (root.edge === "top" ? 0 : group.height - r)
            }
        }

        Grid {
            id: row

            anchors.centerIn: parent
            opacity: group.contentOpacity
            visible: opacity > 0
            columns: root.vertical ? 1 : Math.max(1, children.length)
            spacing: Theme.spacing.normal
            verticalItemAlignment: Grid.AlignVCenter
            horizontalItemAlignment: Grid.AlignHCenter

            Repeater {
                id: mods
                model: group.names

                Loader {
                    required property string modelData
                    readonly property bool want: status === Loader.Ready && (item?.shown ?? true)
                    sourceComponent: root.registry[modelData] ?? (modelData.startsWith("custom-") ? customC : modelData.startsWith("drawer-") ? drawerC : null)
                    onLoaded: if (modelData.startsWith("custom-") || modelData.startsWith("drawer-") || modelData.startsWith("slider-")) item.modId = modelData
                    visible: want
                    BarActionArea { mod: parent.modelData; screenName: root.screenName }
                }
            }
        }
    }

    readonly property alias leftGroup: gLeft
    readonly property alias centerGroup: gCenter
    readonly property alias rightGroup: gRight
    Group {
        id: gLeft
        side: "left"
        x: 0
        y: 0
        namesKey: JSON.stringify(root.groups.left ?? [])
    }
    Group {
        id: gCenter
        side: "center"
        readonly property real lo: gLeft.visible ? (root.vertical ? gLeft.height : gLeft.width) + Theme.spacing.small : 0
        readonly property real hi: (root.vertical ? root.height : root.width) - (gRight.visible ? (root.vertical ? gRight.height : gRight.width) + Theme.spacing.small : 0)
        readonly property real len: root.vertical ? height : width
        readonly property real along: Math.max(lo, Math.min(hi - len, ((root.vertical ? root.height : root.width) - len) / 2))
        readonly property bool fits: hi - lo >= len
        opacity: fits ? 1 : 0
        enabled: fits
        x: root.vertical ? 0 : along
        readonly property real reach: root.islandShape === "attached" && !root.attached ? root.edgeGap : 0
        readonly property real inset: root.islandShape === "pill" && root.edgeGap === 0 ? Math.round(root.height * 0.12) : 0
        y: root.vertical ? along : (root.edge === "top" ? -reach : 0) + inset
        height: root.vertical ? stackLen : root.height + reach - inset * 2
        readonly property var act: root.islandShape !== "" && !root.vertical ? Svc.Island.current : null
        readonly property bool acting: act !== null
        width: root.vertical ? parent.width : Math.max(rowLen, acting ? activity.implicitWidth + hPadding * 2 : 0)
        contentOpacity: acting ? 0 : 1
        Behavior on width { enabled: Theme.animScale > 0 && root.islandShape !== ""; NumberAnimation { duration: Theme.duration("expressiveDefaultSpatial"); easing.type: Easing.OutCubic } }
        Behavior on contentOpacity { enabled: Theme.animScale > 0; NumberAnimation { duration: Theme.duration("expressiveFastEffects") } }
        IslandActivity {
            id: activity
            anchors.centerIn: parent
            item: gCenter.act
            barHeight: gCenter.height
            opacity: gCenter.acting ? 1 : 0
            visible: opacity > 0
            Behavior on opacity { enabled: Theme.animScale > 0; NumberAnimation { duration: Theme.duration("expressiveFastEffects") } }
        }
        namesKey: JSON.stringify(root.groups.center ?? [])
    }
    Group {
        id: gRight
        side: "right"
        x: root.vertical ? 0 : root.width - width
        y: root.vertical ? root.height - height : 0
        namesKey: JSON.stringify(root.groups.right ?? [])
    }

    Component { id: actionsC; Actions {} }
    Component { id: winctlC; WindowControls {} }
    Component { id: workspacesC; Workspaces { screenName: root.screenName } }
    Component { id: focusC; FocusedWindow { screenName: root.screenName } }
    Component { id: taskbarC; Taskbar { screenName: root.screenName } }
    Component { id: clockC; Clock { screenName: root.screenName } }
    Component { id: visualiserC; BarVisualiser { screenName: root.screenName } }
    Component { id: mediaC; Media { screenName: root.screenName } }
    Component { id: trayC; Tray {} }
    Component { id: networkC; Network {} }
    Component { id: bluetoothC; Bluetooth {} }
    Component { id: volumeC; Volume {} }
    Component { id: settingsC; SettingsButton {} }
    Component { id: controlC; ControlButton {} }
    Component { id: keyboardC; KeyboardLayout {} }
    Component { id: locksC; LockKeys {} }
    Component { id: themeC; LookChip {} }
    Component { id: oskC; OskChip {} }
    Component { id: weatherC; BarWeather {} }
    Component { id: sysmonC; BarSysmon { screenName: root.screenName } }
    Component { id: batteryC; Battery {} }
    Component {
        id: recordC
        Grid {
            readonly property bool shown: rec.shown || priv.shown || caf.shown || foc.shown || inh.shown || prn.shown || pad.shown || orc.shown || fail.shown
            visible: shown
            columns: root.vertical ? 1 : Math.max(1, children.length)
            spacing: Theme.spacing.small
            verticalItemAlignment: Grid.AlignVCenter
            horizontalItemAlignment: Grid.AlignHCenter
            RecordIndicator { id: rec }
            PrivacyIndicator { id: priv }
            CaffeineIndicator { id: caf }
            FocusIndicator { id: foc }
            InhibitIndicator { id: inh }
            PrintIndicator { id: prn }
            GamepadIndicator { id: pad }
            OrcaIndicator { id: orc }
            FailedUnitsChip { id: fail }
        }
    }
    Component { id: powerC; PowerButton { screenName: root.screenName } }
    Component { id: notifsC; NotifBell {} }
    Component { id: trashC; TrashChip {} }
    Component { id: aiusageC; AiUsageChips {} }
    Component { id: githubC; GitHubChip {} }
    Component { id: customC; CustomModule {} }
    Component { id: sliderC; BarSlider {} }

    readonly property var drawers: BD.normalize(Config.get("barDrawers", []))
    Component {
        id: drawerC
        Grid {
            id: dr
            property string modId: ""
            readonly property var cfg: root.drawers.find(d => d.id === modId) ?? null
            readonly property bool shown: cfg !== null && cfg.modules.length > 0
            property bool open: true
            property bool hovered: false
            onCfgChanged: if (cfg && !dr.inited) { dr.open = cfg.open; dr.inited = true; }
            property bool inited: false
            readonly property bool showing: open || (cfg?.hover === true && hovered)
            columns: root.vertical ? 1 : Math.max(1, children.length)
            spacing: Theme.spacing.normal
            verticalItemAlignment: Grid.AlignVCenter
            horizontalItemAlignment: Grid.AlignHCenter
            HoverHandler {
                enabled: dr.cfg?.hover === true
                onHoveredChanged: if (hovered) { closeLater.stop(); dr.hovered = true; } else closeLater.restart()
            }
            Timer { id: closeLater; interval: Config.forScreen("bar", root.screenName, "autoHideDelay", 600); onTriggered: dr.hovered = false }
            IconButton {
                icon: dr.showing ? (root.vertical ? "expand_less" : "chevron_left") : (dr.cfg?.icon ?? "more_horiz")
                tooltip: dr.showing ? Svc.I18n.tr("Thu ngăn kéo") : Svc.I18n.tr("Mở ngăn kéo")
                fallback: ""
                type: dr.showing ? "filled" : "tonal"
                padding: 3
                iconSize: Theme.barFor(root.screenName).iconSize
                onClicked: { dr.open = !dr.showing; dr.hovered = false; }
            }
            Repeater {
                model: dr.showing ? (dr.cfg?.modules ?? []) : []
                Loader {
                    required property string modelData
                    readonly property bool want: status === Loader.Ready && (item?.shown ?? true)
                    sourceComponent: root.registry[modelData] ?? (modelData.startsWith("custom-") ? customC : null)
                    onLoaded: if (modelData.startsWith("custom-") || modelData.startsWith("slider-")) item.modId = modelData
                    visible: want
                    BarActionArea { mod: parent.modelData; screenName: root.screenName }
                }
            }
        }
    }
}
