import QtQuick
import QtQuick.Effects
import "strings.js" as S
import "layout.js" as LL
// the shell's date formats and names (lib/datefmt.js, copied in by sddm-install.sh stage): the same
// dates as the lock screen, custom patterns included
import "datefmt.js" as D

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
    readonly property var cardW: wd("card")
    readonly property var barW: wd("buttons")
    readonly property var dateW: wd("date")
    readonly property var dateO: dateW ? dateW.opts : ({})
    readonly property var cardO: cardW ? cardW.opts : ({})
    readonly property var barO: barW ? barW.opts : ({})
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

    // ── desktop widgets: clock, calendar, text ────────────────────────────
    // The lock screen draws these with the desktop's own views (modules/widgets/WidgetBody.qml); the
    // greeter can't load the shell's QML, so they are repeated here with the same styles, options, sizes
    // and palette — what Settings → Login shows on the lock screen is what the login screen shows.
    property date now: new Date()
    Timer { interval: 1000; running: true; repeat: true; onTriggered: root.now = new Date() }
    readonly property var locale: Qt.locale(lang === "zh" ? "zh_CN" : lang === "en" ? "en_US" : "vi_VN")
    readonly property string hh: S.hourText(now.getHours(), hour12)
    readonly property string mm: Qt.formatTime(now, "mm")
    readonly property string ampm: hour12 ? tr(now.getHours() < 12 ? "am" : "pm") : ""
    readonly property var names: D.NAMES[lang] || D.NAMES.en
    function fmtDate(d, pattern) { return D.fmt(d, pattern, lang); }
    // text straight on the background keeps the dark palette in light mode (Theme.deskColors); on a card
    // it follows the shell's colours
    readonly property bool light: on("light", false)
    readonly property var shellPal: ({ primary: cPrimary, onPrimary: cOnPrimary, secondary: cfg("secondary", cPrimary), tertiary: cfg("tertiary", cPrimary),
                                       onSurface: cOnSurface, onVariant: cOnVariant, outline: cOutline })
    readonly property var deskPal: ({ primary: cfg("deskPrimary", shellPal.primary), onPrimary: cfg("deskOnPrimary", shellPal.onPrimary),
                                      secondary: cfg("deskSecondary", shellPal.secondary), tertiary: cfg("deskTertiary", shellPal.tertiary),
                                      onSurface: cfg("deskOnSurface", shellPal.onSurface), onVariant: cfg("deskOnSurfaceVariant", shellPal.onVariant),
                                      outline: cfg("deskOutline", shellPal.outline) })
    function palOf(o) { return o && o.card === true ? shellPal : deskPal; }
    readonly property real radiusLarge: Number(cfg("radiusLarge", "16"))
    readonly property int fontSmall: Number(cfg("fontSmall", "11"))
    readonly property int fontLarger: Number(cfg("fontLarger", "15"))
    // the desktop widgets' card (WidgetBody Card)
    Component {
        id: deskCardC
        Rectangle {
            radius: root.radiusLarge
            color: Qt.alpha(root.cSurface, root.light ? 0.85 : 0.55)
            border.width: 1
            border.color: Qt.alpha(root.cOnSurface, 0.08)
        }
    }
    // the widgets in the layout's order, each in its box (w × h of the screen)
    Repeater {
        model: root.lay.widgets.filter(w => w.type === "clock" || w.type === "calendar" || w.type === "text")
        Item {
            id: dw
            required property var modelData
            readonly property var o: modelData.opts || ({})
            readonly property var pal: root.palOf(o)
            width: (modelData.w || 0.2) * root.width
            height: (modelData.h || 0.2) * root.height
            readonly property var p: LL.place(modelData, root.width, root.height, width, height)
            x: p.x; y: p.y
            opacity: o.opacity === undefined ? 1 : o.opacity
            Loader { anchors.fill: parent; active: dw.o.card === true; sourceComponent: deskCardC }
            // "fit" types are laid out at their design size and scaled to the box (WidgetBody)
            readonly property real k: dw.modelData.type === "calendar" ? Math.max(0.3, Math.min(width / 300, height / 300)) : 1
            Loader {
                width: parent.width / dw.k; height: parent.height / dw.k
                scale: dw.k; transformOrigin: Item.TopLeft
                sourceComponent: ({ clock: clockC, calendar: calendarC, text: textC })[dw.modelData.type]
                property alias w: dw
            }
        }
    }

    Component {
        id: clockC
        Item {
            id: clk
            readonly property var dw: parent ? parent.w : null
            readonly property var o: dw ? dw.o : ({})
            readonly property var pal: dw ? dw.pal : root.deskPal
            readonly property string st: o.style || "big"
            readonly property bool sec: o.seconds === true
            readonly property string al: o.align || "left"
            readonly property string t: root.hh + ":" + root.mm + (sec ? ":" + Qt.formatTime(root.now, "ss") : "")
            // scale against the design size; seconds make the line ~1.5× wider
            readonly property real k: Math.min(width / (sec ? 600 : 420), height / 200)
            function xIn(w) { return al === "right" ? col.width - w : al === "center" ? (col.width - w) / 2 : 0; }
            Column {
                id: col
                x: clk.al === "left" ? 0 : clk.al === "right" ? clk.width - width : (clk.width - width) / 2
                anchors.verticalCenter: parent.verticalCenter
                spacing: -6 * clk.k
                Row {
                    visible: clk.st === "big" || clk.st === "minimal"
                    x: clk.xIn(width)
                    spacing: 8 * clk.k
                    Text { textFormat: Text.PlainText;
                        id: bigT
                        text: clk.t
                        font.family: root.fontFamily; font.pixelSize: (clk.st === "minimal" ? 64 : 120) * clk.k
                        font.weight: clk.st === "minimal" ? Font.Light : Font.Bold
                        color: clk.pal.primary; style: Text.Raised; styleColor: Qt.alpha("#000000", 0.25)
                    }
                    // 12-hour: small AM/PM on the baseline
                    Text { textFormat: Text.PlainText;
                        visible: root.hour12
                        y: bigT.height - height - 14 * clk.k
                        text: root.ampm
                        font.family: root.fontFamily; font.pixelSize: (clk.st === "minimal" ? 22 : 34) * clk.k; font.weight: Font.Bold
                        color: clk.pal.primary
                    }
                }
                Row {
                    visible: clk.st === "stacked"
                    x: clk.xIn(width)
                    spacing: 8 * clk.k
                    Text { textFormat: Text.PlainText; anchors.verticalCenter: parent.verticalCenter; text: root.hh; font.family: root.fontFamily; font.pixelSize: 120 * clk.k; font.weight: Font.Black; color: clk.pal.primary }
                    Text { textFormat: Text.PlainText; anchors.verticalCenter: parent.verticalCenter; text: root.mm; font.family: root.fontFamily; font.pixelSize: 120 * clk.k; font.weight: Font.Black; color: clk.pal.tertiary }
                    Text { textFormat: Text.PlainText; anchors.verticalCenter: parent.verticalCenter; visible: clk.sec; text: Qt.formatTime(root.now, "ss"); font.family: root.fontFamily; font.pixelSize: 60 * clk.k; font.weight: Font.Black; color: clk.pal.secondary }
                }
                // LCD digits: its own file (segments.js is copied in when staged; a theme without it
                // loses only this clock, not the login screen)
                Loader {
                    active: clk.st === "digital"
                    visible: active
                    x: clk.xIn(width)
                    source: active ? "LcdClock.qml" : ""
                    onLoaded: { item.text = Qt.binding(() => clk.t); item.digitHeight = Qt.binding(() => 96 * clk.k); item.color = Qt.binding(() => clk.pal.primary); }
                }
                // rolling digits: at rest they are plain digits (the roll is the shell's animation)
                Text { textFormat: Text.PlainText;
                    visible: clk.st === "rolling"
                    x: clk.xIn(width)
                    text: clk.t
                    font.family: root.fontFamily; font.pixelSize: 96 * clk.k; font.weight: Font.Bold
                    color: clk.pal.primary
                }
                Text { textFormat: Text.PlainText;
                    visible: clk.o.showDate !== false
                    x: clk.xIn(width)
                    topPadding: 8 * clk.k
                    text: root.fmtDate(root.now, clk.o.dateFormat || "dddd, dd MMMM")
                    font.family: root.fontFamily; font.pixelSize: 26 * clk.k
                    color: clk.pal.onSurface; style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
                }
            }
        }
    }

    // month calendar (components/MonthCalendar.qml): title + arrows, weekday header (Monday first), the days
    Component {
        id: calendarC
        Item {
            id: cal
            readonly property var dw: parent ? parent.w : null
            readonly property var o: dw ? dw.o : ({})
            readonly property var pal: dw ? dw.pal : root.deskPal
            property int shift: 0
            readonly property date shown: new Date(root.now.getFullYear(), root.now.getMonth() + shift, 1)
            readonly property int lead: (shown.getDay() + 6) % 7
            Column {
                anchors.centerIn: parent
                spacing: 8
                Row {
                    width: grid.width
                    Text { textFormat: Text.PlainText;
                        width: parent.width - (navRow.visible ? navRow.width : 0)
                        text: root.names.MMMM[cal.shown.getMonth()] + ", " + cal.shown.getFullYear()
                        font.family: root.fontFamily; font.pixelSize: root.fontLarger; font.weight: Font.DemiBold
                        color: cal.pal.onSurface; elide: Text.ElideRight
                    }
                    Row {
                        id: navRow
                        visible: cal.o.nav !== false
                        Repeater {
                            model: [{ i: "chevron_left", d: -1 }, { i: "today", d: 0 }, { i: "chevron_right", d: 1 }]
                            Text { textFormat: Text.PlainText;
                                required property var modelData
                                text: modelData.i; font.family: root.iconFont; font.pixelSize: root.fontLarger + 4; color: cal.pal.onSurface
                                MouseArea { anchors.fill: parent; onClicked: cal.shift = parent.modelData.d === 0 ? 0 : cal.shift + parent.modelData.d }
                            }
                        }
                    }
                }
                Grid {
                    id: grid
                    columns: 7; rowSpacing: 2; columnSpacing: 2
                    Repeater {
                        model: cal.o.weekdays !== false ? 7 : 0
                        Text { textFormat: Text.PlainText;
                            required property int index
                            width: 34; horizontalAlignment: Text.AlignHCenter
                            text: root.names.ddd[(index + 1) % 7]
                            font.family: root.fontFamily; font.pixelSize: root.fontSmall; color: cal.pal.onVariant
                        }
                    }
                    Repeater {
                        model: 42
                        Rectangle {
                            required property int index
                            readonly property date day: new Date(cal.shown.getFullYear(), cal.shown.getMonth(), index - cal.lead + 1)
                            readonly property bool inMonth: day.getMonth() === cal.shown.getMonth()
                            readonly property bool today: day.toDateString() === root.now.toDateString()
                            width: 34; height: 30; radius: 15
                            color: today ? cal.pal.primary : "transparent"
                            Text { textFormat: Text.PlainText;
                                anchors.centerIn: parent
                                visible: parent.inMonth || cal.o.otherMonths !== false
                                text: parent.day.getDate()
                                font.family: root.fontFamily; font.pixelSize: root.fontSmall; font.weight: parent.today ? Font.Bold : Font.Normal
                                color: parent.today ? cal.pal.onPrimary : parent.inMonth ? cal.pal.onSurface : cal.pal.outline
                            }
                        }
                    }
                }
            }
        }
    }

    // text ({hello}, {user} = the selected user's login, {name} = their full name)
    Component {
        id: textC
        Text { textFormat: Text.PlainText
            readonly property var dw: parent ? parent.w : null
            readonly property var o: dw ? dw.o : ({})
            text: LL.fillText(o.text, { user: users.currentItem ? users.currentItem.login : "", name: users.currentItem ? users.currentItem.display : "", hello: root.tr("hello") })
            font.family: root.fontFamily; font.pixelSize: o.size || 28; font.weight: Font.DemiBold
            horizontalAlignment: root.halign(o.align || "left")
            verticalAlignment: Text.AlignVCenter
            padding: o.card === true ? 20 : 0
            wrapMode: Text.Wrap
            color: dw ? dw.pal.onSurface : root.cOnSurface
            style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
        }
    }

    Text { textFormat: Text.PlainText;
        visible: !!root.dateW
        readonly property var p: root.dateW ? LL.place(root.dateW, root.width, root.height, width, height) : { x: 0, y: 0 }
        x: p.x; y: p.y
        scale: root.dateW ? root.dateW.scale : 1
        text: root.fmtDate(root.now, ({ long: "dddd, dd MMMM", short: "dd/MM", weekday: "dddd", full: "dddd, dd MMMM yyyy" })[root.dateO.format] || "dddd, dd MMMM")
        color: root.tint(root.dateO.color); font.family: root.fontFamily; font.pixelSize: root.dateO.size || 26
        horizontalAlignment: root.halign(root.dateO.align)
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
