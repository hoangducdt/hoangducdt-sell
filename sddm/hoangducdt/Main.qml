import QtQuick
import QtQuick.Effects
import "strings.js" as S
import "layout.js" as LL

// Hoàng Đức Sell — SDDM login screen. Settings → Login writes theme.conf.user (colours, font,
// background, buttons, and the widget layout shared with the shell's lock screen: layout.js);
// theme.conf holds the defaults.
// Context objects from SDDM: sddm, config, userModel, sessionModel, keyboard.
Rectangle {
    id: root
    width: 1920; height: 1080

    // ── config ────────────────────────────────────────────────────────────
    function cfg(k, d) {
        const v = typeof config !== "undefined" ? config[k] : undefined;
        return v === undefined || v === null || String(v) === "" ? d : String(v);
    }
    function on(k, d) { return cfg(k, d ? "true" : "false") === "true"; }
    function tr(k) { return S.tr(lang, k); }

    readonly property string lang: cfg("language", "vi")
    // a font that lives only in the user's home is shipped in the theme (sddm-install.sh stage)
    FontLoader { id: shippedFont; source: root.cfg("fontFile", "") }
    readonly property string fontFamily: (shippedFont.status === FontLoader.Ready ? shippedFont.name : "") || cfg("font", "") || Qt.application.font.family
    readonly property string position: cfg("position", "center")
    // widgets (clock, date, text, card, buttons) centred at fractions of the screen
    readonly property var lay: LL.decode(cfg("layout", "")) || LL.normalize(LL.fromLegacy({ position: position, clock: cfg("clock", "large") }))
    function wd(t) { return lay.widgets.find(w => w.type === t) ?? null; }
    readonly property var clockW: wd("clock")
    readonly property var cardW: wd("card")
    readonly property var barW: wd("buttons")
    readonly property var dateW: wd("date")
    readonly property var textWs: lay.widgets.filter(w => w.type === "text")
    readonly property var calW: wd("calendar")
    readonly property var calO: calW ? calW.opts : ({})
    readonly property var co: clockW ? clockW.opts : ({})
    readonly property var dateO: dateW ? dateW.opts : ({})
    readonly property var cardO: cardW ? cardW.opts : ({})
    readonly property var barO: barW ? barW.opts : ({})
    // the clock uses the desktop clock's styles (shared with the lock screen): drawn here in the
    // nearest of this theme's four looks, sized to its box
    readonly property string clockStyle: clockW ? (({ big: "large", minimal: "light", stacked: "stacked", digital: "large", rolling: "large",
                                                     large: "large", light: "light" })[co.style] ?? "large") : "none"
    function tint(c) { return c === "accent" ? cPrimary : c === "white" ? "white" : cOnSurface; }
    function halign(a) { return a === "left" ? Text.AlignLeft : a === "right" ? Text.AlignRight : Text.AlignHCenter; }
    readonly property bool hour12: on("hour12", false)
    readonly property real corner: Number(cfg("radius", "16"))
    readonly property real dim: Number(cfg("dim", "0.35"))
    readonly property string bgType: cfg("backgroundType", "color")
    readonly property string bgFile: cfg("background", "")
    readonly property color cPrimary: cfg("primary", "#9ccbfb")
    readonly property color cOnPrimary: cfg("onPrimary", "#222d37")
    readonly property color cSurface: cfg("surface", "#111418")
    readonly property color cContainer: cfg("surfaceContainer", "#202227")
    readonly property color cOnSurface: cfg("onSurface", "#e1e2e8")
    readonly property color cOnVariant: cfg("onSurfaceVariant", "#adafb4")
    readonly property color cOutline: cfg("outline", "#6f7176")
    readonly property color cError: cfg("error", "#ffb4ab")
    readonly property string iconFont: "Material Symbols Rounded"

    readonly property bool hasSddm: typeof sddm !== "undefined"
    property int userIndex: typeof userModel !== "undefined" && userModel.lastIndex >= 0 ? userModel.lastIndex : 0
    property int sessionIndex: typeof sessionModel !== "undefined" && sessionModel.lastIndex >= 0 ? sessionModel.lastIndex : 0
    property bool busy: false
    property string error: ""
    // staged for Settings' preview (sddm-greeter --test-mode logs nobody in): ✕ / Esc close it.
    // The greeter connects nothing to the engine's quit(): log a marker instead (it goes to the journal) and
    // sddm-install.sh preview ends the greeter when it sees it.
    readonly property bool previewMode: on("preview", false)
    function closePreview() { console.log("sell-preview: close"); }
    Shortcut { sequence: "Escape"; enabled: root.previewMode; onActivated: root.closePreview() }

    color: cSurface

    function login() {
        if (previewMode) { error = tr("previewOnly"); password.text = ""; return; }
        if (busy || !hasSddm) return;
        busy = true;
        error = "";
        // no user list (hidden users, LDAP…): the typed name
        const name = users.count > 0 && users.currentItem ? users.currentItem.login : (userName.text.trim() || userModel.lastUser || "");
        sddm.login(name, password.text, sessionIndex);
    }

    Connections {
        target: root.hasSddm ? sddm : null
        ignoreUnknownSignals: true
        function onLoginFailed() { root.busy = false; root.error = root.tr("failed"); password.text = ""; password.forceActiveFocus(); shake.restart(); }
        function onLoginSucceeded() { root.busy = false; }
    }

    // Hidden views exposing model roles (SDDM models only give data through delegates).
    ListView {
        id: users
        visible: false
        width: 1; height: 1
        model: typeof userModel !== "undefined" ? userModel : null
        currentIndex: root.userIndex
        delegate: Item {
            required property string name
            required property string realName
            required property string icon
            readonly property string login: name
            readonly property string display: realName || name
            readonly property string face: icon
        }
    }
    ListView {
        id: sessions
        visible: false
        width: 1; height: 1
        model: typeof sessionModel !== "undefined" ? sessionModel : null
        currentIndex: root.sessionIndex
        delegate: Item { required property string name; readonly property string label: name }
    }

    // ── background ────────────────────────────────────────────────────────
    Rectangle {
        anchors.fill: parent
        visible: root.bgType === "color"
        gradient: Gradient {
            orientation: Gradient.Vertical
            GradientStop { position: 0; color: Qt.tint(root.cSurface, Qt.alpha(root.cPrimary, 0.10)) }
            GradientStop { position: 1; color: root.cSurface }
        }
        Rectangle {   // soft accent glow, like the shell's tinted surfaces
            width: parent.width * 0.7; height: width; radius: width / 2
            x: parent.width * 0.55; y: -height * 0.45
            color: Qt.alpha(root.cPrimary, 0.08)
        }
    }
    Image {
        anchors.fill: parent
        visible: root.bgType === "image"
        source: root.bgType === "image" && root.bgFile ? Qt.resolvedUrl(root.bgFile) : ""
        fillMode: Image.PreserveAspectCrop
        sourceSize: Qt.size(Math.max(1, root.width), Math.max(1, root.height))   // the screen's size, not the file's
        asynchronous: true
        cache: false
    }
    Loader {
        anchors.fill: parent
        active: root.bgType === "video" && root.bgFile !== ""
        Component.onCompleted: if (active) setSource("VideoBg.qml", { source: Qt.resolvedUrl(root.bgFile) })
    }
    Rectangle { anchors.fill: parent; color: "black"; opacity: root.dim }

    // ── clock ─────────────────────────────────────────────────────────────
    property date now: new Date()
    Timer { interval: 1000; running: true; repeat: true; onTriggered: root.now = new Date() }
    readonly property var locale: Qt.locale(lang === "zh" ? "zh_CN" : lang === "en" ? "en_US" : "vi_VN")
    readonly property string hh: S.hourText(now.getHours(), hour12)
    readonly property string mm: Qt.formatTime(now, "mm")
    readonly property string ampm: hour12 ? tr(now.getHours() < 12 ? "am" : "pm") : ""
    readonly property string dateText: now.toLocaleDateString(locale, lang === "zh" ? "M月d日 dddd" : "dddd, d MMMM")

    Component {
        id: clockC
        Column {
            spacing: 4
            // as wide as what shows (the box the layout places and keeps on screen)
            width: Math.max(c1.visible ? c1.implicitWidth : 0, c2.visible ? c2.implicitWidth : 0, c3.visible ? c3.implicitWidth : 0, c4.visible ? c4.implicitWidth : 0)
            readonly property int align: root.halign(root.co.align)
            readonly property real px: root.clockW && root.clockW.h ? root.clockW.h * root.height / (root.clockStyle === "stacked" ? 1.7 : 1.25) : (root.co.size || 110)
            readonly property string t: root.hh + ":" + root.mm + (root.co.seconds ? ":" + Qt.formatTime(root.now, "ss") : "")
            // large / light: one line of digits
            Text { textFormat: Text.PlainText;
                id: c1
                visible: root.clockStyle === "large" || root.clockStyle === "light"
                width: parent.width; horizontalAlignment: parent.align
                text: parent.t + (root.ampm ? " " + root.ampm : "")
                color: root.tint(root.co.color); font.family: root.fontFamily; font.pixelSize: parent.px; font.weight: root.clockStyle === "light" ? Font.Thin : Font.Light
            }
            // stacked: hours over minutes, minutes in the accent colour
            Text { textFormat: Text.PlainText;
                id: c2
                visible: root.clockStyle === "stacked"
                width: parent.width; horizontalAlignment: parent.align
                text: root.hh; color: root.tint(root.co.color); font.family: root.fontFamily; font.pixelSize: parent.px; font.weight: Font.Bold
                lineHeight: 0.8
            }
            Text { textFormat: Text.PlainText;
                id: c3
                visible: root.clockStyle === "stacked"
                width: parent.width; horizontalAlignment: parent.align
                text: root.mm + (root.co.seconds ? ":" + Qt.formatTime(root.now, "ss") : ""); color: root.cPrimary; font.family: root.fontFamily; font.pixelSize: parent.px; font.weight: Font.Bold
                lineHeight: 0.8
            }
            // minimal: time · weekday on one small line
            Text { textFormat: Text.PlainText;
                id: c4
                visible: root.clockStyle === "minimal"
                width: parent.width; horizontalAlignment: parent.align
                text: parent.t + (root.ampm ? " " + root.ampm : "") + "  ·  " + root.now.toLocaleDateString(root.locale, "dddd")
                color: root.tint(root.co.color); font.family: root.fontFamily; font.pixelSize: parent.px * 0.3; font.weight: Font.Medium
            }
        }
    }

    // month calendar: weekday header (Monday first) and the days, today highlighted
    Component {
        id: calendarC
        Column {
            spacing: 6
            readonly property int y0: root.now.getFullYear()
            readonly property int m0: root.now.getMonth()
            readonly property int lead: (new Date(y0, m0, 1).getDay() + 6) % 7
            readonly property int days: new Date(y0, m0 + 1, 0).getDate()
            readonly property int prevDays: new Date(y0, m0, 0).getDate()
            Text { textFormat: Text.PlainText;
                width: parent.width; horizontalAlignment: Text.AlignHCenter
                text: root.now.toLocaleDateString(root.locale, "MMMM yyyy")
                color: root.tint(root.calO.color); font.family: root.fontFamily; font.pixelSize: 20; font.weight: Font.DemiBold
            }
            Grid {
                columns: 7; spacing: 4
                Repeater {
                    model: root.calO.weekdays !== false ? 7 : 0
                    Text { textFormat: Text.PlainText;
                        required property int index
                        width: 38; horizontalAlignment: Text.AlignHCenter
                        text: root.locale.dayName((index + 1) % 7, Locale.ShortFormat)
                        color: root.cOnVariant; font.family: root.fontFamily; font.pixelSize: 13
                    }
                }
                Repeater {
                    model: 42
                    Rectangle {
                        required property int index
                        readonly property int d: index - parent.parent.lead + 1
                        readonly property bool inMonth: d >= 1 && d <= parent.parent.days
                        readonly property bool today: inMonth && d === root.now.getDate()
                        width: 38; height: 32; radius: 16
                        color: today ? root.cPrimary : "transparent"
                        Text { textFormat: Text.PlainText;
                            anchors.centerIn: parent
                            visible: parent.inMonth || root.calO.otherMonths !== false
                            text: parent.inMonth ? parent.d : parent.d < 1 ? parent.parent.parent.prevDays + parent.d : parent.d - parent.parent.parent.days
                            color: parent.today ? root.cOnPrimary : parent.inMonth ? root.tint(root.calO.color) : root.cOutline
                            font.family: root.fontFamily; font.pixelSize: 15; font.weight: parent.today ? Font.Bold : Font.Normal
                        }
                    }
                }
            }
        }
    }
    Loader {
        active: !!root.calW
        sourceComponent: calendarC
        readonly property var p: root.calW ? LL.place(root.calW, root.width, root.height, width, height) : { x: 0, y: 0 }
        x: p.x; y: p.y
        // fitted to its box (the calendar is laid out at its natural size)
        scale: root.calW ? (root.calW.h ? Math.min(root.calW.h * root.height / Math.max(1, height), root.calW.w * root.width / Math.max(1, width)) : (root.calW.scale || 1)) : 1
    }
    Loader {
        id: clock
        active: !!root.clockW
        sourceComponent: clockC
        readonly property var p: root.clockW ? LL.place(root.clockW, root.width, root.height, width, height) : { x: 0, y: 0 }
        x: p.x; y: p.y
        scale: root.clockW ? (root.clockW.scale || 1) : 1
    }
    Text { textFormat: Text.PlainText;
        visible: !!root.dateW
        readonly property var p: root.dateW ? LL.place(root.dateW, root.width, root.height, width, height) : { x: 0, y: 0 }
        x: p.x; y: p.y
        scale: root.dateW ? root.dateW.scale : 1
        text: root.now.toLocaleDateString(root.locale, ({ long: root.lang === "zh" ? "M月d日 dddd" : "dddd, d MMMM", short: "dd/MM", weekday: "dddd", full: root.lang === "zh" ? "yyyy年M月d日 dddd" : "dddd, d MMMM yyyy" })[root.dateO.format] || "dddd, d MMMM")
        color: root.tint(root.dateO.color); font.family: root.fontFamily; font.pixelSize: root.dateO.size || 26
        horizontalAlignment: root.halign(root.dateO.align)
    }
    // text widgets ({user} = the selected user's login, {name} = their full name)
    Repeater {
        model: root.textWs
        Text { textFormat: Text.PlainText;
            required property var modelData
            readonly property var p: LL.place(modelData, root.width, root.height, width, height)
            x: p.x; y: p.y
            // fitted to its box (shared with the lock screen), else its own scale
            scale: modelData.h ? Math.min(modelData.w * root.width / Math.max(1, implicitWidth), modelData.h * root.height / Math.max(1, implicitHeight)) : (modelData.scale || 1)
            text: LL.fillText(modelData.opts.text, { user: users.currentItem ? users.currentItem.login : "", name: users.currentItem ? users.currentItem.display : "", hello: root.tr("hello") })
            color: root.tint(modelData.opts.color); font.family: root.fontFamily; font.pixelSize: modelData.opts.size || 30
            font.weight: modelData.opts.bold === false ? Font.Normal : Font.DemiBold
            horizontalAlignment: root.halign(modelData.opts.align)
        }
    }

    // ── login card ────────────────────────────────────────────────────────
    Rectangle {
        id: card
        width: root.cardO.width || 380
        height: col.implicitHeight + 56
        radius: root.corner * 1.5
        color: Qt.alpha(root.cContainer, (root.cardO.opacity === undefined ? 85 : root.cardO.opacity) / 100)
        border.width: 1
        border.color: Qt.alpha(root.cOutline, 0.35)
        readonly property var p: LL.place(root.cardW, root.width, root.height, width, height)
        x: p.x; y: p.y
        scale: root.cardW.scale

        SequentialAnimation {
            id: shake
            loops: 2
            NumberAnimation { target: col; property: "x"; to: 40; duration: 50 }
            NumberAnimation { target: col; property: "x"; to: 16; duration: 70 }
            NumberAnimation { target: col; property: "x"; to: 28; duration: 50 }
        }

        Column {
            id: col
            x: 28; y: 28
            width: parent.width - 56
            spacing: 14

            // avatar (AccountsService face icon, else the initial)
            Item {
                visible: root.cardO.avatar !== false
                width: 104; height: 104
                anchors.horizontalCenter: parent.horizontalCenter
                Rectangle {
                    anchors.fill: parent; radius: width / 2
                    color: Qt.alpha(root.cPrimary, 0.18)
                    border.width: 2; border.color: root.cPrimary
                    Text { textFormat: Text.PlainText;
                        anchors.centerIn: parent
                        visible: face.status !== Image.Ready
                        text: (users.currentItem ? users.currentItem.display : "?").charAt(0).toUpperCase()
                        color: root.cPrimary; font.family: root.fontFamily; font.pixelSize: 44; font.weight: Font.Medium
                    }
                }
                Image {
                    id: face
                    anchors.fill: parent; anchors.margins: 4
                    source: !users.currentItem || !users.currentItem.face ? "" : users.currentItem.face.charAt(0) === "/" ? "file://" + users.currentItem.face : users.currentItem.face
                    fillMode: Image.PreserveAspectCrop
                    sourceSize: Qt.size(256, 256)
                    visible: false
                }
                Item {
                    id: faceMask
                    anchors.fill: face
                    layer.enabled: true
                    visible: false
                    Rectangle { anchors.fill: parent; radius: width / 2 }
                }
                MultiEffect {
                    anchors.fill: face
                    source: face
                    maskEnabled: true
                    maskSource: faceMask
                    visible: face.status === Image.Ready
                }
            }

            // user name, with arrows when there are several users
            Row {
                // (the arrows stay with several users even when the name is hidden)
                visible: root.cardO.name !== false || users.count > 1
                anchors.horizontalCenter: parent.horizontalCenter
                spacing: 8
                IconBtn { visible: users.count > 1; icon: "chevron_left"; size: 32; flat: true; onClicked: root.userIndex = (root.userIndex + users.count - 1) % users.count }
                Text { textFormat: Text.PlainText;
                    anchors.verticalCenter: parent.verticalCenter
                    visible: users.count > 0 && root.cardO.name !== false
                text: users.currentItem ? users.currentItem.display : root.tr("user")
                    color: root.cOnSurface; font.family: root.fontFamily; font.pixelSize: 22; font.weight: Font.Medium
                }
                IconBtn { visible: users.count > 1; icon: "chevron_right"; size: 32; flat: true; onClicked: root.userIndex = (root.userIndex + 1) % users.count }
            }

            // user name box, only when SDDM lists no users
            Rectangle {
                visible: users.count === 0
                width: parent.width; height: 52
                radius: height / 2
                color: Qt.alpha(root.cSurface, 0.7)
                border.width: userName.activeFocus ? 2 : 1
                border.color: userName.activeFocus ? root.cPrimary : Qt.alpha(root.cOutline, 0.6)
                TextInput {
                    id: userName
                    anchors.left: parent.left; anchors.right: parent.right
                    anchors.leftMargin: 20; anchors.rightMargin: 20
                    anchors.verticalCenter: parent.verticalCenter
                    text: typeof userModel !== "undefined" ? (userModel.lastUser || "") : ""
                    color: root.cOnSurface
                    selectionColor: root.cPrimary
                    font.family: root.fontFamily; font.pixelSize: 18
                    clip: true
                    KeyNavigation.tab: password
                    onAccepted: password.forceActiveFocus()
                    Text { textFormat: Text.PlainText;
                        anchors.verticalCenter: parent.verticalCenter
                        visible: !userName.text
                        text: root.tr("user")
                        color: root.cOnVariant; font: userName.font
                    }
                }
            }

            // password + login arrow
            Rectangle {
                width: parent.width; height: 52
                radius: height / 2
                color: Qt.alpha(root.cSurface, 0.7)
                border.width: password.activeFocus ? 2 : 1
                border.color: root.error ? root.cError : password.activeFocus ? root.cPrimary : Qt.alpha(root.cOutline, 0.6)
                TextInput {
                    id: password
                    anchors.left: parent.left; anchors.right: go.left
                    anchors.leftMargin: 20; anchors.rightMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    echoMode: TextInput.Password
                    passwordCharacter: "●"
                    color: root.cOnSurface
                    selectionColor: root.cPrimary
                    font.family: root.fontFamily; font.pixelSize: 18
                    clip: true
                    focus: true
                    enabled: !root.busy
                    onAccepted: root.login()
                    onTextChanged: if (text) root.error = ""
                    Text { textFormat: Text.PlainText;
                        anchors.verticalCenter: parent.verticalCenter
                        visible: !password.text
                        text: root.tr("password")
                        color: root.cOnVariant; font: password.font
                    }
                }
                Rectangle {
                    id: go
                    width: 40; height: 40; radius: 20
                    anchors.right: parent.right; anchors.rightMargin: 6
                    anchors.verticalCenter: parent.verticalCenter
                    color: goArea.containsMouse ? Qt.lighter(root.cPrimary, 1.1) : root.cPrimary
                    Text { textFormat: Text.PlainText;
                        anchors.centerIn: parent
                        text: root.busy ? "progress_activity" : "arrow_forward"
                        font.family: root.iconFont; font.pixelSize: 24; color: root.cOnPrimary
                        RotationAnimation on rotation { running: root.busy; from: 0; to: 360; duration: 900; loops: Animation.Infinite }
                    }
                    MouseArea { id: goArea; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: root.login() }
                }
            }

            Text { textFormat: Text.PlainText;
                width: parent.width
                horizontalAlignment: Text.AlignHCenter
                visible: text !== ""
                text: root.error || (typeof keyboard !== "undefined" && keyboard.capsLock ? root.tr("capsLock") : "")
                color: root.error ? root.cError : root.cOnVariant
                font.family: root.fontFamily; font.pixelSize: 14
                wrapMode: Text.Wrap
            }
        }
    }

    // ── bottom bar: session, keyboard, power ──────────────────────────────
    Grid {
        id: bar
        columns: root.barO.layout === "column" ? 1 : 99
        // the buttons widget's place (session/keyboard stay reachable even without it: bottom centre)
        readonly property var p: LL.place(root.barW || { x: 0.5, y: 0.96 }, root.width, root.height, width, height)
        x: p.x; y: p.y
        scale: root.barW ? root.barW.scale : 1
        spacing: 10

        Rectangle {
            z: sessMenu.visible ? 1 : 0          // its menu over the buttons after it
            visible: root.on("showSession", true) && sessions.count > 0
            height: 44; width: sessRow.implicitWidth + 28; radius: 22
            color: sessArea.containsMouse || sessMenu.visible ? Qt.alpha(root.cContainer, 0.95) : Qt.alpha(root.cContainer, 0.7)
            Row {
                id: sessRow
                anchors.centerIn: parent; spacing: 8
                Text { textFormat: Text.PlainText; text: "desktop_windows"; font.family: root.iconFont; font.pixelSize: 20; color: root.cOnSurface; anchors.verticalCenter: parent.verticalCenter }
                Text { textFormat: Text.PlainText; text: sessions.currentItem ? sessions.currentItem.label : root.tr("session"); font.family: root.fontFamily; font.pixelSize: 15; color: root.cOnSurface; anchors.verticalCenter: parent.verticalCenter }
            }
            MouseArea { id: sessArea; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: sessMenu.visible = !sessMenu.visible }

            // session list, opening upwards
            Rectangle {
                id: sessMenu
                visible: false
                width: Math.max(220, sessCol.implicitWidth + 16); height: sessCol.implicitHeight + 16
                // opens away from the nearest screen edge (the buttons can sit anywhere now)
                y: bar.y < root.height / 2 ? parent.height + 8 : -height - 8
                radius: root.corner
                color: Qt.alpha(root.cContainer, 0.97)
                border.width: 1; border.color: Qt.alpha(root.cOutline, 0.35)
                Column {
                    id: sessCol
                    x: 8; y: 8
                    Repeater {
                        model: typeof sessionModel !== "undefined" ? sessionModel : null
                        Rectangle {
                            required property int index
                            required property string name
                            width: sessMenu.width - 16; height: 38; radius: root.corner / 2
                            color: index === root.sessionIndex ? Qt.alpha(root.cPrimary, 0.18) : itemArea.containsMouse ? Qt.alpha(root.cOnSurface, 0.08) : "transparent"
                            Text { textFormat: Text.PlainText; x: 12; anchors.verticalCenter: parent.verticalCenter; text: parent.name; font.family: root.fontFamily; font.pixelSize: 15; color: index === root.sessionIndex ? root.cPrimary : root.cOnSurface }
                            MouseArea { id: itemArea; anchors.fill: parent; hoverEnabled: true; onClicked: { root.sessionIndex = parent.index; sessMenu.visible = false; password.forceActiveFocus(); } }
                        }
                    }
                }
            }
        }
        IconBtn { visible: root.on("showKeyboard", false) && vk.status === Loader.Ready; icon: "keyboard"; tip: root.tr("keyboard"); onClicked: vk.item.shown = !vk.item.shown }
        IconBtn { visible: !!root.barW && root.on("showSuspend", true) && (root.previewMode || !root.hasSddm || sddm.canSuspend); icon: "bedtime"; tip: root.tr("suspend"); size: root.barO.size || 44; label: root.barO.labels === true; onClicked: if (root.hasSddm) sddm.suspend() }
        IconBtn { visible: !!root.barW && root.on("showReboot", true) && (root.previewMode || !root.hasSddm || sddm.canReboot); icon: "restart_alt"; tip: root.tr("reboot"); size: root.barO.size || 44; label: root.barO.labels === true; onClicked: if (root.hasSddm) sddm.reboot() }
        IconBtn { visible: !!root.barW && root.on("showPower", true) && (root.previewMode || !root.hasSddm || sddm.canPowerOff); icon: "power_settings_new"; tip: root.tr("powerOff"); size: root.barO.size || 44; label: root.barO.labels === true; danger: true; onClicked: if (root.hasSddm) sddm.powerOff() }
    }

    Loader {
        id: vk
        active: root.on("showKeyboard", false)
        source: "VirtualKeyboard.qml"
        width: parent.width
        anchors.bottom: parent.bottom
        z: 10
    }

    component IconBtn: Rectangle {
        id: btn
        property string icon
        property string tip
        property bool danger: false
        property int size: 44
        property bool label: false       // the tip as a label beside it (buttons widget option)
        property bool flat: false        // no background (the card's user arrows)
        z: area.containsMouse ? 1 : 0    // its tooltip over the next button
        signal clicked
        width: size + (label ? labelText.implicitWidth + 16 : 0); height: size; radius: size / 2
        color: area.containsMouse ? (danger ? Qt.alpha(root.cError, 0.3) : Qt.alpha(root.cContainer, 0.95)) : flat ? "transparent" : Qt.alpha(root.cContainer, 0.7)
        Text { textFormat: Text.PlainText; x: (btn.size - width) / 2; anchors.verticalCenter: parent.verticalCenter; text: btn.icon; font.family: root.iconFont; font.pixelSize: btn.size * 0.5; color: btn.danger && area.containsMouse ? root.cError : root.cOnSurface }
        Text { textFormat: Text.PlainText; id: labelText; visible: btn.label; x: btn.size; anchors.verticalCenter: parent.verticalCenter; text: btn.tip; font.family: root.fontFamily; font.pixelSize: 14; color: root.cOnSurface }
        MouseArea { id: area; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: btn.clicked() }
        Rectangle {   // tooltip
            visible: area.containsMouse && btn.tip !== "" && !btn.label
            width: tipText.implicitWidth + 16; height: 28; radius: 8
            y: bar.y < root.height / 2 ? btn.height + 8 : -height - 8; x: (btn.width - width) / 2
            color: root.cContainer
            Text { textFormat: Text.PlainText; id: tipText; anchors.centerIn: parent; text: btn.tip; font.family: root.fontFamily; font.pixelSize: 13; color: root.cOnSurface }
        }
    }

    Component.onCompleted: (users.count === 0 ? userName : password).forceActiveFocus()

    // preview: a way out (the test-mode greeter has no window decorations)
    Rectangle {
        visible: root.previewMode
        anchors.top: parent.top; anchors.right: parent.right; anchors.margins: 24
        width: 44; height: 44; radius: 22
        color: closeArea.containsMouse ? Qt.alpha(root.cContainer, 0.95) : Qt.alpha(root.cContainer, 0.7)
        Text { textFormat: Text.PlainText; anchors.centerIn: parent; text: "close"; font.family: root.iconFont; font.pixelSize: 22; color: root.cOnSurface }
        MouseArea { id: closeArea; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: root.closePreview() }
    }
}
