import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import Quickshell.Widgets
import Quickshell.Wayland
import qs.config
import qs.theme
import qs.services
import qs.components
import "../dashboard"
import "../../lib/widgets.js" as W

// A desktop widget's content (the type's own view, scaled for "fit" types, optional card) for a
// box of `box.w × box.h`. Used by the desktop widgets (WidgetHost) and the lock screen.
// (Root id "win": the views below read win.op(…), win.live, win.wd.)
Item {
    id: win
    property var wd: ({ type: "", options: {} })
    property var box: ({ w: width, h: height })
    property bool live: true
    property string corner: "bottom-left"   // a visualiser's screen corner (its bars grow out of it)
    readonly property var r: box
    readonly property var info: Widgets.types[wd.type] ?? ({})
    readonly property var o: wd.options ?? ({})
    function op(k: string): var { return W.opt(win.wd, k); }
    // Content scaling: "fit" types are laid out at their design size and scaled uniformly to
    // the box (min of both ratios); the others fill the box with their own layout.
    readonly property bool fit: ["calendar", "timer", "media", "lyrics", "usage", "weather", "user", "uptime", "aqi"].includes(wd.type)
    readonly property real k: fit ? Math.max(0.3, Math.min(r.w / (info.w || r.w), r.h / (info.h || r.h))) : 1
    // text drawn straight on the wallpaper keeps the dark palette in light mode (Theme.deskColors);
    // on a card it follows the mode like the rest of the shell
    readonly property var pal: op("card") === true ? Theme.colors : Theme.deskColors
    opacity: win.wd.opacity ?? 1
    Card { anchors.fill: parent; visible: win.op("card") === true }
    Item {
        readonly property bool scaledText: true   // StyledText inside switches to Qt rendering (no jagged glyphs)
        width: parent.width / win.k
        height: parent.height / win.k
        scale: win.k
        transformOrigin: Item.TopLeft
        Loader {
        anchors.fill: parent
        sourceComponent: ({ clock: clockC, calendar: calendarC, text: textC, timer: timerC, notes: notesC, media: mediaC, lyrics: lyricsC,
                            visualiser: visC, usage: usageC, weather: weatherC, image: imageC, user: userC,
                            label: labelC, sticker: stickerC, button: buttonC, shortcuts: shortcutsC, folder: folderC, quote: quoteC, uptime: uptimeC, rss: rssC, aqi: aqiC, map: mapC })[win.wd.type] ?? null
        }
    }

    // Card background used by boxed widgets
    component Card: StyledRect {
    radius: Theme.rounding.large
    color: Qt.alpha(Theme.colors.m3surface, Theme.light ? 0.85 : 0.55)
    border.width: 1
    border.color: Qt.alpha(Theme.colors.m3onSurface, 0.08)
}

// 6.73: the newer types, one file each
Component { id: labelC; LabelView { body: win } }
Component { id: stickerC; StickerView { body: win } }
Component { id: buttonC; ButtonView { body: win } }
Component { id: shortcutsC; ShortcutsView { body: win } }
Component { id: folderC; FolderView { body: win } }
Component { id: quoteC; QuoteView { body: win } }
Component { id: uptimeC; UptimeView { body: win } }
Component { id: rssC; RssView { body: win } }
Component { id: aqiC; AqiView { body: win } }
Component { id: mapC; MapView { body: win } }

Component {
    id: clockC
    Item {
        id: clk
        readonly property string st: win.op("style") ?? "big"
        readonly property bool sec: win.op("seconds") === true
        readonly property string al: win.op("align") ?? "left"
        readonly property int la: al === "right" ? Qt.AlignRight : al === "center" ? Qt.AlignHCenter : Qt.AlignLeft
        function t(): string { return Theme.fmtTime(ck.date, sec, false); }
        // (seconds: not while the screens are dimmed / off — nobody sees them, each one redraws the layer)
        SystemClock { id: ck; precision: clk.sec && !Idle.blanking ? SystemClock.Seconds : SystemClock.Minutes }
        // Scale against the design size; seconds make the line ~1.5× wider.
        readonly property real k: Math.min(width / (sec ? 600 : 420), height / 200)
        ColumnLayout {
            x: clk.al === "left" ? 0 : clk.al === "right" ? clk.width - width : (clk.width - width) / 2
            anchors.verticalCenter: parent.verticalCenter
            spacing: -6 * clk.k
            RowLayout {
                visible: ["big", "minimal"].includes(clk.st)
                Layout.alignment: clk.la
                spacing: 8 * clk.k
                StyledText {
                    text: clk.t()
                    font.pixelSize: (clk.st === "minimal" ? 64 : 120) * clk.k
                    font.weight: clk.st === "minimal" ? Font.Light : Font.Bold
                    color: win.pal.m3primary
                    style: Text.Raised; styleColor: Qt.alpha("#000000", 0.25)
                }
                // 12-hour: small AM/PM on the baseline
                StyledText {
                    visible: Theme.hour12
                    Layout.alignment: Qt.AlignBottom
                    Layout.bottomMargin: 14 * clk.k
                    text: Theme.ampm(ck.date)
                    font.pixelSize: (clk.st === "minimal" ? 22 : 34) * clk.k
                    font.weight: Font.Bold
                    color: win.pal.m3primary
                }
            }
            RowLayout {
                visible: clk.st === "stacked"
                Layout.alignment: clk.la
                spacing: 8 * clk.k
                StyledText { text: Theme.fmtHour(ck.date); font.pixelSize: 120 * clk.k; font.weight: Font.Black; color: win.pal.m3primary }
                StyledText { text: Qt.formatTime(ck.date, "mm"); font.pixelSize: 120 * clk.k; font.weight: Font.Black; color: win.pal.m3tertiary }
                StyledText { visible: clk.sec; text: Qt.formatTime(ck.date, "ss"); font.pixelSize: 60 * clk.k; font.weight: Font.Black; color: win.pal.m3secondary }
            }
            SegmentClock { visible: clk.st === "digital"; Layout.alignment: clk.la; text: clk.t(); digitHeight: 96 * clk.k; color: win.pal.m3primary }
            RollingText { visible: clk.st === "rolling"; Layout.alignment: clk.la; text: clk.t(); pixelSize: 96 * clk.k; color: win.pal.m3primary; stillFrom: clk.sec ? text.lastIndexOf(":") + 1 : -1 }
            StyledText {
                visible: win.op("showDate") !== false
                Layout.alignment: clk.la
                Layout.topMargin: 8 * clk.k
                text: Theme.fmtDate(ck.date, win.op("dateFormat") || "dddd, dd MMMM")
                font.pixelSize: 26 * clk.k
                color: win.pal.m3onSurface
                style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
            }
        }
    }
}
Component { id: calendarC; Item { MonthCalendar { anchors.centerIn: parent; pal: win.pal; nav: win.op("nav") !== false; weekdays: win.op("weekdays") !== false; otherMonths: win.op("otherMonths") !== false } } }
Component {
    id: textC
    StyledText {
        text: win.op("text") ?? ""
        font.pixelSize: win.op("size") ?? 28
        horizontalAlignment: ({ left: Text.AlignLeft, center: Text.AlignHCenter, right: Text.AlignRight })[win.op("align")] ?? Text.AlignLeft
        padding: win.op("card") ? Theme.padding.large : 0
        font.weight: Font.DemiBold
        wrapMode: Text.Wrap
        elide: Text.ElideNone
        color: win.pal.m3onSurface
        style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
        verticalAlignment: Text.AlignVCenter
    }
}
Component {
    id: timerC
    Item {
        ColumnLayout {
            anchors.centerIn: parent
            StyledText { Layout.alignment: Qt.AlignHCenter; text: Countdown.total > 0 ? Countdown.fmt(Countdown.remaining) : "00:00"; font.pixelSize: 40; font.weight: Font.Bold; color: win.pal.m3primary }
            RowLayout {
                Layout.alignment: Qt.AlignHCenter
                Repeater {
                    model: String(win.op("presets") ?? "").split(/[,; ]+/).map(Number).filter(n => n > 0).slice(0, 5)
                    Chip { required property int modelData; text: modelData + "'"; onClicked: Countdown.start(modelData * 60, I18n.tr("Hẹn giờ ") + modelData + I18n.tr(" phút")) }
                }
                IconButton { visible: Countdown.total > 0; icon: Countdown.running ? "pause" : "play_arrow"; padding: 4; onClicked: Countdown.running ? Countdown.pause() : Countdown.resume() }
                IconButton { visible: Countdown.total > 0; icon: "stop"; padding: 4; onClicked: Countdown.stop() }
            }
        }
    }
}
Component {
    id: notesC
    Item {
        // services/Notes.qml: the same notes as Quick Actions (no editor overwrites the other's)
        Component.onCompleted: ta.text = Notes.text
        Connections { target: Notes; function onTextChanged() { if (ta.text !== Notes.text && !ta.activeFocus) ta.text = Notes.text; } }
        Flickable {
            anchors.fill: parent
            anchors.margins: Theme.padding.large
            contentHeight: ta.implicitHeight
            clip: true
            TextEdit {
                id: ta
                width: parent.width
                wrapMode: TextEdit.Wrap
                color: win.pal.m3onSurface
                font.family: Theme.fontFamily
                font.pixelSize: win.op("size") ?? 14
                onTextChanged: Notes.set(text)
            }
        }
    }
}
Component { id: mediaC; Item { MediaCard { anchors.fill: parent; anchors.margins: Theme.padding.large; active: win.live; pal: win.pal } } }
Component { id: lyricsC; LyricsView { active: win.live; fontSize: win.op("size") ?? 22 } }
Component {
    id: visC
    Visualiser {
        id: vis
        // grows out of its screen corner: hangs down in a top corner, bass on the corner side
        readonly property string corner: win.corner
        transform: Scale {
            origin.x: vis.width / 2; origin.y: vis.height / 2
            xScale: vis.corner.endsWith("right") ? -1 : 1
            yScale: vis.corner.startsWith("top") ? -1 : 1
        }
        active: win.live
        style: win.op("style") ?? "bars"
        gap: 0.22
        baseAlpha: 0.75
        fade: 0.9
        color: win.pal.m3primary
    }
}
Component {
    id: usageC
    UsageWidget {
        pal: win.pal
        active: win.live
        rows: W.usageRows(win.wd.options)
        layout: win.op("layout") ?? "rings"
        looks: win.op("looks") ?? ({})
        disk: win.op("disk") || "/"
        iface: win.op("iface") || "auto"
    }
}
Component {
    id: weatherC
    RowLayout {
        id: wv
        anchors.margins: win.op("card") ? Theme.padding.large : 0
        readonly property var f: Weather.forecast
        Hold { service: Weather; want: win.live && Weather.city !== "" }
        spacing: 14
        // icon | big temperature + sky · place · feels / high-low / humidity
        MaterialIcon { Layout.alignment: Qt.AlignVCenter; icon: wv.f?.icon ?? "cloud_off"; fill: 1; font.pixelSize: 56; color: win.pal.m3primary; style: Text.Raised; styleColor: Qt.alpha("#000000", 0.25) }
        ColumnLayout {
            Layout.fillWidth: true
            Layout.alignment: Qt.AlignVCenter
            spacing: 0
            RowLayout {
                Layout.fillWidth: true
                spacing: 10
                StyledText { text: wv.f ? wv.f.temp + Weather.unitLabel : (Weather.city ? "…" : I18n.tr("Thời tiết")); font.pixelSize: wv.f ? 40 : 22; font.weight: Font.Bold; color: win.pal.m3onSurface; style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3) }
                StyledText {
                    visible: win.op("label") !== false && !!wv.f
                    Layout.fillWidth: true
                    Layout.alignment: Qt.AlignBaseline
                    text: I18n.tr(wv.f?.label ?? "")
                    elide: Text.ElideRight
                    font.pixelSize: 17; font.weight: Font.DemiBold; color: win.pal.m3primary; style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
                }
            }
            StyledText {
                visible: text !== ""
                Layout.fillWidth: true
                elide: Text.ElideRight
                text: !Weather.city ? I18n.tr("Đặt thành phố trong Cài đặt → Chung → Thời tiết")
                    : [win.op("place") !== false ? (Weather.shortPlace || Weather.city) : "",
                       win.op("feels") !== false && wv.f?.feels != null ? I18n.tr("cảm giác ") + wv.f.feels + "°" : ""].filter(x => x).join("  ·  ")
                font.pixelSize: 15; color: win.pal.m3onSurface; style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
            }
            StyledText {
                visible: win.op("details") !== false && !!wv.f
                Layout.fillWidth: true
                elide: Text.ElideRight
                text: wv.f ? ["↑ " + (wv.f.days?.[0]?.max ?? "–") + "°  ↓ " + (wv.f.days?.[0]?.min ?? "–") + "°", wv.f.humidity != null ? I18n.tr("độ ẩm ") + wv.f.humidity + "%" : ""].filter(x => x).join("  ·  ") : ""
                font.pixelSize: 13; color: win.pal.m3onSurfaceVariant; style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
            }
        }
    }
}
Component {
    id: imageC
    ClippingRectangle {
        radius: win.op("radius") ?? 16
        color: "transparent"
        Image { anchors.fill: parent; source: win.op("path") ? "file://" + win.op("path") : ""; fillMode: Image.PreserveAspectCrop; asynchronous: true; sourceSize: Qt.size(width * 2, height * 2) }
        StyledText { visible: !win.op("path"); anchors.centerIn: parent; text: I18n.tr("Chọn ảnh trong chế độ chỉnh widget"); color: win.pal.m3onSurfaceVariant }
    }
}
Component {
    id: userC
    Item {
        SystemClock { id: uck; precision: SystemClock.Minutes }
        RowLayout {
            anchors.fill: parent
            anchors.margins: Theme.padding.large
            spacing: Theme.spacing.large
            Avatar { visible: win.op("avatar") !== false; size: 64 }
            ColumnLayout {
                spacing: 2
                StyledText { text: Paths.home.split("/").pop(); size: "larger"; font.weight: Font.Bold }
                StyledText { visible: win.op("greeting") !== false; text: (uck.date.getHours() < 11 ? I18n.tr("Chào buổi sáng") : uck.date.getHours() < 18 ? I18n.tr("Chào buổi chiều") : I18n.tr("Chào buổi tối")); color: win.pal.m3onSurfaceVariant }
            }
        }
    }
}
}
