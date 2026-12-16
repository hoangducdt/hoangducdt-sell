import QtQuick
import QtQuick.Layouts
import QtQuick.Effects
import QtMultimedia
import Quickshell
import Quickshell.Widgets
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/niri.js" as N
import "../../lib/wallpaper.js" as W
import "../../lib/lock.js" as LK
import "../../sddm/hoangducdt/layout.js" as LL
import "../../lib/locknotifs.js" as LN
import "../widgets"

// One screen of the lock screen: Settings → Login's background and widgets (the same layout the
// SDDM theme draws), the password card wired to Lock (ctl).
Item {
    id: root

    required property var ctl
    // 6.128: in the grace after an idle lock, a click or a real pointer move unlocks (lib/lock.js graceMoved:
    // not the pointer just being where it was when the lock came up)
    property var graceFrom: null
    HoverHandler {
        enabled: !root.preview && root.interactive && root.ctl.graceLeft > 0
        onPointChanged: {
            const p = { x: point.position.x, y: point.position.y };
            if (!root.graceFrom) root.graceFrom = p;
            else if (LK.graceMoved(root.graceFrom, p)) root.ctl.graceInput();
        }
        onEnabledChanged: root.graceFrom = null
    }
    TapHandler {
        enabled: !root.preview && root.interactive && root.ctl.graceLeft > 0
        onTapped: root.ctl.graceInput()
    }
    property bool preview: false
    property bool interactive: true          // false: a picture (Settings' layout editor)
    property bool shown: true                // false: its window is hidden (the preview, closed)
    property var layoutOverride: null        // the editor's draft
    property string screenName: ""
    signal closePreview()

    readonly property var opts: LoginTheme.opts
    readonly property var layout: LL.normalize(layoutOverride ?? opts.layout ?? LL.fromLegacy(opts))
    // bumped whenever a widget moves or resizes (the editor's handles follow)
    property int geomRev: 0
    // a widget's box on this surface (scaled), for the editor's handles
    function rectOf(id: string): rect {
        for (let i = 0; i < widgetRep.count; i++) {
            const it = widgetRep.itemAt(i);
            if (it && it.w.id === id) {
                const s = it.scale, cx = it.x + it.width / 2, cy = it.y + it.height / 2;
                return Qt.rect(cx - it.width * s / 2, cy - it.height * s / 2, it.width * s, it.height * s);
            }
        }
        return Qt.rect(0, 0, 0, 0);
    }
    readonly property string bgPath: LoginTheme.bgPath(opts.background, screenName)
    readonly property string bgKind: W.kind(bgPath) ?? ""
    readonly property string user: Quickshell.env("USER") ?? ""

    focus: interactive
    Keys.onEscapePressed: if (root.preview) root.closePreview()

    // ── 6.69: in / out. The lock screen (and the preview, each time it opens) rises out of black: the
    // whole surface fades in while the widgets settle from a slight zoom; unlocking (Lock.leaving) fades
    // it out before the lock drops. The editor's picture (not interactive) never moves. Theme.duration is
    // 0 with reduce motion. ──
    readonly property bool animated: interactive
    function enter(): void {
        if (!animated) return;
        outAnim.stop();
        opacity = 0; stage.scale = 1.04;
        inAnim.restart();
    }
    Component.onCompleted: if (shown) enter()
    onShownChanged: if (shown) enter()
    Connections {
        target: root.ctl
        function onLeavingChanged() { if (root.ctl.leaving && root.animated) { inAnim.stop(); outAnim.restart(); } }
    }
    ParallelAnimation {
        id: inAnim
        NumberAnimation { target: root; property: "opacity"; to: 1; duration: Theme.duration("normal"); easing.type: Easing.OutCubic }
        NumberAnimation { target: stage; property: "scale"; to: 1; duration: Theme.duration("expressiveDefaultSpatial"); easing.type: Easing.OutCubic }
    }
    ParallelAnimation {
        id: outAnim
        NumberAnimation { target: root; property: "opacity"; to: 0; duration: Theme.duration("expressiveSlowEffects"); easing.type: Easing.InCubic }
        NumberAnimation { target: stage; property: "scale"; to: 0.98; duration: Theme.duration("expressiveSlowEffects"); easing.type: Easing.InCubic }
    }

    SystemClock { id: clock; precision: SystemClock.Seconds }

    // ── background ──
    Rectangle {
        anchors.fill: parent
        gradient: Gradient {
            GradientStop { position: 0; color: Qt.tint(Theme.colors.m3surface, Qt.alpha(Theme.colors.m3primary, 0.14)) }
            GradientStop { position: 1; color: Theme.colors.m3surface }
        }
    }
    Image {
        anchors.fill: parent
        visible: root.bgKind === "image" || root.bgKind === "video"
        source: root.bgKind === "image" ? W.fileUrl(root.bgPath) : root.bgKind === "video" ? Thumbs.get(root.bgPath) : ""
        // decoded at the screen's size, not the file's (an 8K wallpaper)
        sourceSize: Qt.size(Math.max(1, root.width) * root.dpr, Math.max(1, root.height) * root.dpr)
        fillMode: Image.PreserveAspectCrop
        asynchronous: true
    }
    // video backgrounds play: the lock screen a copy at the screen's size, Settings' picture a small
    // preview clip (only while Settings is open); the still above shows until it starts
    readonly property real dpr: QsWindow.window?.screen?.devicePixelRatio ?? 1
    readonly property string videoPlay: LK.videoPlay({ kind: bgKind, shown: shown && visible, interactive, settingsOpen: ShellState.settingsOpen,
                                                       w: Math.round(width * dpr), h: Math.round(height * dpr) })
    readonly property string videoUrl: videoPlay === "scaled" ? W.fileUrl(ScaledVideos.get(bgPath, Math.round(width * dpr), Math.round(height * dpr), screenName))
        // physical pixels, like the wallpaper: the same scaled copy serves both
        : videoPlay === "clip" ? PreviewClips.get(bgPath) : ""
    Loader {
        anchors.fill: parent
        active: root.videoUrl !== "" && root.shotPath === ""
        sourceComponent: Video {
            source: root.videoUrl
            fillMode: VideoOutput.PreserveAspectCrop
            loops: MediaPlayer.Infinite
            muted: true
            autoPlay: true
        }
    }
    // 6.89 (lockScreen.screenshot): what this screen showed just before locking, blurred, over the
    // background (ShellState.lock shoots it; the preview and Settings' picture keep the background)
    readonly property string shotPath: interactive ? LK.shotFile(ShellState.lockShotBase, ShellState.lockShotStamp, screenName) : ""
    Image {
        id: shot
        anchors.fill: parent
        visible: false
        source: root.shotPath ? W.fileUrl(root.shotPath) : ""
        cache: false
        asynchronous: true
        // (half the screen's pixels, as shot: blurred anyway)
        sourceSize: Qt.size(Math.max(1, root.width) * root.dpr / 2, Math.max(1, root.height) * root.dpr / 2)
        fillMode: Image.PreserveAspectCrop
    }
    MultiEffect {
        anchors.fill: parent
        visible: shot.status === Image.Ready
        source: shot
        blurEnabled: true; blur: 1.0; blurMax: 64
        autoPaddingEnabled: false
    }
    Rectangle { anchors.fill: parent; color: "black"; opacity: root.opts.background === "color" && shot.status !== Image.Ready ? 0 : root.opts.dim }

    // ── widgets (by id: stable while one moves or changes) ──
    function tint(c: string): color { return c === "accent" ? Theme.colors.m3primary : c === "white" ? "white" : Theme.colors.m3onSurface; }
    function halign(a: string): int { return a === "left" ? Text.AlignLeft : a === "right" ? Text.AlignRight : Text.AlignHCenter; }
    readonly property string idsKey: LL.idsKey(layout)
    // the widgets' layer (scaled by the in / out animation; 1 otherwise, so rectOf's boxes hold)
    Item {
        id: stage
        anchors.fill: parent
        transformOrigin: Item.Center
    Repeater {
        id: widgetRep
        model: JSON.parse(root.idsKey)
        Loader {
            id: wl
            required property string modelData
            readonly property var wd: LL.find(root.layout, modelData) ?? { id: modelData, type: "text", x: 0.5, y: 0.5, scale: 1, opts: {} }
            readonly property var p: LL.place(wd, root.width, root.height, width, height)
            x: p.x
            y: p.y
            scale: wd.scale ?? 1
            transformOrigin: Item.Center
            // a desktop widget: the same view as on the desktop, in its box
            readonly property bool desk: LL.isDesk(wd.type)
            onXChanged: root.geomRev++
            onYChanged: root.geomRev++
            onWidthChanged: root.geomRev++
            onHeightChanged: root.geomRev++
            onScaleChanged: root.geomRev++
            sourceComponent: desk ? deskC : (({ date: dateC, card: cardC, buttons: buttonsC, notifs: notifsC })[wd.type] ?? null)
            property var w: wd
            property var o: wd.opts ?? ({})
        }
    }
    }

    // Desktop widgets (clock, calendar, resources, weather, music…): the desktop's own views.
    // {hello}/{user}/{name} in a text widget are filled in here.
    Component {
        id: deskC
        WidgetBody {
            readonly property var w: parent ? parent.w : ({})
            // its own size (the Loader takes it): the widget's box on this screen
            width: (w.w ?? 0.2) * root.width
            height: (w.h ?? 0.2) * root.height
            wd: ({ type: w.type ?? "", opacity: w.opts?.opacity ?? 1,
                   options: w.type === "text" ? Object.assign({}, w.opts, { text: LL.fillText(w.opts?.text ?? "", { user: root.user, name: root.ctl.realName || root.user, hello: I18n.tr("Xin chào") }) }) : (w.opts ?? {}) })
            box: ({ w: width, h: height })
            live: root.visible
            corner: LL.cornerOf(w)
        }
    }
    Component {
        id: dateC
        StyledText {
            readonly property var o: parent ? parent.o : ({})
            text: Theme.fmtDate(clock.date, ({ long: "dddd, dd MMMM", short: "dd/MM", weekday: "dddd", full: "dddd, dd MMMM yyyy" })[o.format] ?? "dddd, dd MMMM")
            font.pixelSize: o.size ?? 26
            horizontalAlignment: root.halign(o.align)
            color: root.tint(o.color)
        }
    }
    Component {
        id: cardC
        StyledRect {
            readonly property var o: parent ? parent.o : ({})
            width: o.width ?? 380
            height: col.implicitHeight + 48
            radius: Theme.rounding.extraLarge
            color: Qt.alpha(Theme.colors.m3surfaceContainer, (o.opacity ?? 85) / 100)
            border.width: 1
            border.color: Qt.alpha(Theme.colors.m3outline, 0.35)
            ColumnLayout {
                id: col
                anchors.centerIn: parent
                width: parent.width - 48
                spacing: Theme.spacing.normal
                Avatar { visible: parent.parent.o.avatar !== false; size: 84; Layout.alignment: Qt.AlignHCenter }
                StyledText { visible: parent.parent.o.name !== false; Layout.alignment: Qt.AlignHCenter; text: root.ctl.realName || root.user; font.pixelSize: 20; font.weight: Font.DemiBold }
                // 6.69: the field shows its state (lib/lock.js fieldState): checking (pulsing ring), the
                // fail wait (a bar running down), a failed try (red, shakes), Caps Lock (tertiary); the
                // placeholder says the same in words
                StyledRect {
                    id: field
                    Layout.fillWidth: true
                    implicitHeight: 48
                    radius: Theme.rounding.full
                    readonly property string look: LK.fieldState({ busy: root.ctl.busy, waitLeft: root.ctl.waitLeft, caps: Locks.caps,
                                                                    error: root.ctl.messageIsError && !pw.text, focus: pw.activeFocus })
                    readonly property color tone: ({ error: Theme.colors.m3error, wait: Theme.colors.m3error, caps: Theme.colors.m3tertiary,
                                                    busy: Theme.colors.m3primary, focus: Theme.colors.m3primary })[look] ?? Theme.colors.m3outline
                    color: look === "error" || look === "caps" ? Qt.tint(Qt.alpha(Theme.colors.m3surface, 0.7), Qt.alpha(tone, 0.14))
                         : Qt.alpha(Theme.colors.m3surface, 0.7)
                    border.width: look === "idle" ? 1 : 2
                    border.color: look === "idle" ? Qt.alpha(tone, 0.6) : look === "wait" ? Qt.alpha(tone, 0.5) : tone
                    Behavior on border.color { ColorAnimation { duration: Theme.duration("expressiveDefaultEffects") } }
                    transform: Translate { id: shakeX }
                    // a wrong password: a short shake (none with reduce motion)
                    SequentialAnimation {
                        id: shake
                        readonly property int step: Math.round(45 * Theme.animScale)
                        NumberAnimation { target: shakeX; property: "x"; to: -10; duration: shake.step }
                        NumberAnimation { target: shakeX; property: "x"; to: 9; duration: shake.step * 2 }
                        NumberAnimation { target: shakeX; property: "x"; to: -6; duration: shake.step * 2 }
                        NumberAnimation { target: shakeX; property: "x"; to: 3; duration: shake.step * 2 }
                        NumberAnimation { target: shakeX; property: "x"; to: 0; duration: shake.step }
                    }
                    Connections {
                        target: root.ctl
                        function onFailsChanged() { if (root.ctl.fails > 0 && root.interactive && Theme.animScale > 0) shake.restart(); }
                    }
                    // checking: the ring breathes
                    Rectangle {
                        anchors.fill: parent
                        radius: parent.radius
                        color: "transparent"
                        border.width: 2
                        border.color: Theme.colors.m3primary
                        visible: field.look === "busy" && !Theme.calm
                        SequentialAnimation on opacity {
                            running: field.look === "busy" && !Theme.calm
                            loops: Animation.Infinite
                            NumberAnimation { from: 1; to: 0.2; duration: Theme.duration("normal"); easing.type: Easing.InOutSine }
                            NumberAnimation { from: 0.2; to: 1; duration: Theme.duration("normal"); easing.type: Easing.InOutSine }
                        }
                    }
                    // the fail wait running down
                    Rectangle {
                        anchors.bottom: parent.bottom
                        anchors.left: parent.left
                        anchors.leftMargin: parent.height / 2   // (radius is "full": a huge number)
                        anchors.bottomMargin: 3
                        height: 3
                        radius: 1.5
                        color: Theme.colors.m3error
                        visible: field.look === "wait"
                        width: (parent.width - parent.height) * LK.waitProgress(root.ctl.waitUntil, root.ctl.waitTotal ?? 0, root.ctl.now)
                        Behavior on width { NumberAnimation { duration: Theme.duration("expressiveDefaultEffects") } }
                    }
                    TextInput {
                        id: pw
                        Keys.onPressed: e => { if (!root.preview && root.ctl.graceInput?.()) { e.accepted = true; return; } EmacsKeys.handle(pw, e, [], true); }   // 6.106; 6.128: grace
                        anchors.fill: parent
                        anchors.leftMargin: 20
                        anchors.rightMargin: 56
                        verticalAlignment: TextInput.AlignVCenter
                        echoMode: TextInput.Password
                        passwordCharacter: "•"
                        color: Theme.colors.m3onSurface
                        font.family: Theme.fontFamily
                        font.pixelSize: 18
                        focus: root.interactive
                        // stays enabled (disabling drops the focus): submit() ignores input while busy/waiting
                        enabled: root.interactive
                        Component.onCompleted: if (root.interactive) forceActiveFocus()
                        onAccepted: { root.ctl.submit(text); text = ""; }
                        Keys.onEscapePressed: { if (root.preview) root.closePreview(); else text = ""; }
                        StyledText {
                            visible: !pw.text
                            anchors.verticalCenter: parent.verticalCenter
                            // the words follow the field's state; a new phrase fades in (not every countdown tick)
                            readonly property string want: ({ busy: I18n.tr("Đang kiểm tra…"),
                                                              wait: I18n.tr("Thử lại sau ") + root.ctl.waitLeft + " s",
                                                              error: I18n.tr("Sai mật khẩu — nhập lại"),
                                                              caps: I18n.tr("Mật khẩu (Caps Lock đang bật)") })[field.look] ?? I18n.tr("Mật khẩu")
                            readonly property string kind: field.look === "focus" ? "idle" : field.look
                            text: want
                            color: field.look === "error" ? Theme.colors.m3error : field.look === "caps" ? Theme.colors.m3tertiary : Theme.colors.m3onSurfaceVariant
                            Behavior on color { ColorAnimation { duration: Theme.duration("expressiveDefaultEffects") } }
                            onKindChanged: if (Theme.animScale > 0) { hintIn.restart(); hintSlide.restart(); }
                            NumberAnimation on opacity { id: hintIn; from: 0; to: 1; duration: Theme.duration("expressiveDefaultEffects"); running: false }
                            transform: Translate { id: hintY; y: 0 }
                            NumberAnimation { id: hintSlide; target: hintY; property: "y"; from: 6; to: 0; duration: Theme.duration("expressiveDefaultEffects"); easing.type: Easing.OutCubic }
                        }
                    }
                    IconButton {
                        anchors.right: parent.right
                        anchors.rightMargin: 6
                        anchors.verticalCenter: parent.verticalCenter
                        icon: root.ctl.busy ? "hourglass_top" : "arrow_forward"
                        tooltip: I18n.tr("Mở khoá")
                        type: "filled"
                        padding: 8
                        onClicked: { root.ctl.submit(pw.text); pw.text = ""; }
                    }
                }
                StyledText {
                    Layout.fillWidth: true
                    visible: text !== ""
                    horizontalAlignment: Text.AlignHCenter
                    wrapMode: Text.Wrap
                    text: root.ctl.message || (!root.preview && root.ctl.graceLeft > 0 ? I18n.tr("Nhấn phím hoặc chạm để mở, không cần mật khẩu (%1 s)").arg(root.ctl.graceLeft)
                                               : Locks.caps ? I18n.tr("Caps Lock đang bật") : "")
                    color: root.ctl.messageIsError ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
                    size: "small"
                }
                // 6.17: keyboard layout (tap: next), Caps Lock, battery — what matters before typing
                RowLayout {
                    Layout.alignment: Qt.AlignHCenter
                    spacing: Theme.spacing.small
                    Chip {
                        visible: Niri.keyboardLayout !== ""
                        icon: "keyboard"
                        text: N.layoutShort(Niri.keyboardLayout)
                        tooltip: Niri.keyboardLayout
                        onClicked: if (!root.preview) Niri.action("switch-layout", "next")
                    }
                    Chip { visible: Locks.caps; icon: "keyboard_capslock"; text: I18n.tr("Caps Lock"); selected: true }
                    Chip {
                        visible: Battery.present
                        icon: Battery.icon
                        text: Math.round(Battery.level * 100) + "%"
                        selected: !Battery.charging && Battery.level <= 0.15
                    }
                }
                // fingerprint (5.84): tap to scan again after a miss or a timeout
                RowLayout {
                    visible: root.interactive && (root.ctl.fpAvailable ?? false)
                    Layout.alignment: Qt.AlignHCenter
                    Layout.maximumWidth: parent.width
                    spacing: Theme.spacing.small
                    IconButton {
                        icon: "fingerprint"
                        type: root.ctl.fpScanning ? "filled" : "tonal"
                        tooltip: I18n.tr("Quét vân tay")
                        onClicked: root.ctl.fpRetry()
                    }
                    StyledText {
                        Layout.fillWidth: true
                        wrapMode: Text.Wrap
                        text: root.ctl.fpText ?? ""
                        color: Theme.colors.m3onSurfaceVariant
                        size: "small"
                    }
                }
            }
        }
    }
    Component {
        id: buttonsC
        Grid {
            readonly property var o: parent ? parent.o : ({})
            columns: o.layout === "column" ? 1 : 99
            spacing: Theme.spacing.normal
            Repeater {
                model: [{ id: "suspend", icon: "bedtime", label: I18n.tr("Ngủ"), on: root.opts.buttons.suspend }, { id: "reboot", icon: "restart_alt", label: I18n.tr("Khởi động lại"), on: root.opts.buttons.reboot },
                        { id: "poweroff", icon: "power_settings_new", label: I18n.tr("Tắt máy"), on: root.opts.buttons.power }].filter(b => b.on)
                Row {
                    required property var modelData
                    spacing: 8
                    IconButton {
                        icon: parent.modelData.icon
                        type: "tonal"
                        iconSize: Math.round((parent.parent.o.size ?? 44) * 0.45)
                        padding: Math.round((parent.parent.o.size ?? 44) * 0.27)
                        onClicked: if (!root.preview) Session.run(parent.modelData.id)
                    }
                    StyledText { visible: parent.parent.o.labels === true; anchors.verticalCenter: parent.verticalCenter; text: parent.modelData.label; color: Theme.colors.m3onSurface }
                }
            }
        }
    }

    // 6.107: notifications since the lock (lib/locknotifs.js): content, app names only or a count, by the
    // widget's option; dismiss one / all; the apps' own action buttons only when turned on. Settings' editor
    // (not interactive): a sample row so the box can be placed.
    Component {
        id: notifsC
        StyledRect {
            id: nw
            readonly property var o: parent ? parent.o : ({})
            readonly property var r: LN.rows(Notifs.history, ShellState.lockedAt, o)
            readonly property var items: root.interactive ? r.items
                : [{ ids: [], app: I18n.tr("Thông báo"), icon: "", entry: "", title: "", body: "", count: 2, time: Date.now() }]
            visible: items.length > 0
            width: o.width ?? 380
            height: ncol.implicitHeight + Theme.padding.normal * 2
            radius: Theme.rounding.large
            color: Qt.alpha(Theme.colors.m3surfaceContainer, 0.82)
            border.width: 1
            border.color: Qt.alpha(Theme.colors.m3outline, 0.35)
            ColumnLayout {
                id: ncol
                anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                anchors.margins: Theme.padding.normal
                spacing: Theme.spacing.small
                Repeater {
                    model: nw.items
                    RowLayout {
                        id: nrow
                        required property var modelData
                        readonly property bool full: (nw.o.content ?? "app") === "show"
                        readonly property var acts: full && nw.o.actions === true && root.interactive
                            ? (Notifs.live(modelData.ids[0])?.actions ?? []).filter(a => a.identifier !== "default").slice(0, 3) : []
                        Layout.fillWidth: true
                        spacing: Theme.spacing.normal
                        readonly property string iconSrc: (nw.o.content ?? "app") === "count" ? "" : Notifs.iconOf("", modelData.icon, modelData.entry)
                        IconImage {
                            implicitSize: 28
                            Layout.alignment: Qt.AlignTop
                            visible: nrow.iconSrc !== ""
                            source: nrow.iconSrc
                        }
                        MaterialIcon { visible: nrow.iconSrc === ""; icon: "notifications_active"; color: Theme.colors.m3primary; Layout.alignment: Qt.AlignTop }
                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 0
                            StyledText {
                                Layout.fillWidth: true
                                elide: Text.ElideRight
                                textFormat: Text.PlainText
                                font.weight: Font.DemiBold
                                text: nrow.full ? (nrow.modelData.title || nrow.modelData.app)
                                    : nrow.modelData.app ? nrow.modelData.app
                                    : I18n.tr("%1 thông báo mới").arg(nrow.modelData.count)
                            }
                            StyledText {
                                Layout.fillWidth: true
                                size: "small"
                                color: Theme.colors.m3onSurfaceVariant
                                elide: Text.ElideRight
                                maximumLineCount: 2
                                wrapMode: Text.Wrap
                                textFormat: Text.PlainText
                                text: nrow.full ? [nrow.modelData.body, nrow.modelData.app + " · " + Qt.formatTime(new Date(nrow.modelData.time), "hh:mm")].filter(x => x).join("\n")
                                    : nrow.modelData.app ? I18n.tr("%1 thông báo mới").arg(nrow.modelData.count) + " · " + Qt.formatTime(new Date(nrow.modelData.time), "hh:mm")
                                    : Qt.formatTime(new Date(nrow.modelData.time), "hh:mm")
                            }
                            Flow {
                                Layout.fillWidth: true
                                visible: nrow.acts.length > 0
                                spacing: 4
                                Repeater {
                                    model: nrow.acts
                                    Chip { required property var modelData; text: modelData.text; onClicked: { modelData.invoke(); Notifs.dismissIds(nrow.modelData.ids); } }
                                }
                            }
                        }
                        IconButton {
                            visible: root.interactive && !root.preview
                            Layout.alignment: Qt.AlignTop
                            icon: "close"; padding: 4
                            tooltip: I18n.tr("Bỏ")
                            onClicked: Notifs.dismissIds(nrow.modelData.ids)
                        }
                    }
                }
                RowLayout {
                    Layout.fillWidth: true
                    visible: root.interactive && (nw.r.more > 0 || (!root.preview && nw.r.total > 1))
                    StyledText {
                        Layout.fillWidth: true
                        size: "small"
                        color: Theme.colors.m3onSurfaceVariant
                        text: nw.r.more > 0 ? I18n.tr("+%1 nữa").arg(nw.r.more) : ""
                    }
                    Chip {
                        visible: !root.preview
                        text: I18n.tr("Xoá hết"); icon: "clear_all"
                        // (all since the lock, the rows past "max" too)
                        onClicked: Notifs.dismissIds(LN.rows(Notifs.history, ShellState.lockedAt, { content: "count" }).items[0]?.ids ?? [])
                    }
                }
            }
        }
    }

    // preview window: a visible way out besides Esc
    IconButton {
        visible: root.preview && root.interactive
        anchors.top: parent.top; anchors.right: parent.right; anchors.margins: 24
        icon: "close"; type: "tonal"; padding: 10
        onClicked: root.closePreview()
    }
}
