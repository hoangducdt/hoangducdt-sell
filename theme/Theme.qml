pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.services
import "../lib/styles.js" as Styles
import "../lib/palette.js" as Palette
import "../lib/fonts.js" as Fonts
import "../lib/edgeshape.js" as Edge
import "../lib/datefmt.js" as D
import "../lib/dock.js" as DockJs
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property string styleName: Styles.canonical(Config.get("appearance.style", "floating"))
    readonly property string mode: Config.get("appearance.mode", "dark") === "light" ? "light" : "dark"
    readonly property bool light: mode === "light"
    readonly property string colorSource: Config.get("appearance.colorSource", "wallpaper")
    readonly property bool performance: Config.get("general.performance", false) || (Config.get("general.performanceOnBattery", true) && Battery.onBattery && Battery.present)
    readonly property bool reduceMotion: Config.get("appearance.reduceMotion", false) === true
    readonly property bool highContrast: Config.get("appearance.highContrast", false) === true
    readonly property bool calm: performance || reduceMotion

    readonly property real uiScale: Config.get("appearance.scale", 1.0)
    readonly property string density: Config.get("appearance.density", "normal")
    readonly property var style: Styles.withDensity(Styles.scaled(Styles.withBar(Styles.resolve(styleName),
        { height: Config.get("bar.thickness", null), iconSize: Config.get("bar.iconSize", null) }), uiScale), density)
    readonly property var styleBar: Styles.resolve(styleName).bar
    readonly property var rounding: style.rounding
    readonly property var spacing: style.spacing
    readonly property var padding: style.padding
    readonly property var bar: style.bar
    readonly property var border: style.border
    readonly property var shadow: style.shadow

    readonly property bool frameOn: Config.get("appearance.frame", null) ?? style.frame.enabled
    readonly property var frame: style.frame
    readonly property bool barOn: Config.get("bar.enabled", true)
    readonly property string barEdge: Edge.barEdge(Config.get("bar.position", "top"))
    readonly property bool barVertical: barEdge === "left" || barEdge === "right"
    readonly property bool barTop: barEdge === "top"
    readonly property color frameColor: layer(colors.m3surface, 0)
    readonly property var insets: Edge.bandInsets({ edge: barEdge, frameOn: frameOn, frameThickness: frame.thickness, barOn: barOn, bar: bar })
    function barEdgeFor(screenName: string): string {
        return Edge.barEdge(Config.forScreen("bar", screenName, "position", "top"));
    }
    function barOnScreen(screenName: string): bool {
        return barOn && Edge.allowedScreens(Config.screensOf("bar"), Quickshell.screens.map(s => s.name)).includes(screenName);
    }
    function dockOnScreen(screenName: string): bool {
        return Config.get("dock.enabled", true) && Edge.allowedScreens(Config.screensOf("dock"), Quickshell.screens.map(s => s.name)).includes(screenName);
    }
    function panelPlaceFor(screenName: string, side: string, fromBar: bool): var {
        return Edge.panelPlace(barOn ? barEdgeFor(screenName) : "top", side, fromBar);
    }
    function barVerticalFor(screenName: string): bool {
        const e = barEdgeFor(screenName);
        return e === "left" || e === "right";
    }
    function barFor(screenName: string): var {
        const h = Config.forScreen("bar", screenName, "thickness", null), i = Config.forScreen("bar", screenName, "iconSize", null);
        if (h === Config.get("bar.thickness", null) && i === Config.get("bar.iconSize", null)) return bar;
        return Styles.scaled(Styles.withBar(Styles.resolve(styleName), { height: h, iconSize: i }), uiScale).bar;
    }
    function insetsFor(screenName: string): var {
        const own = Edge.bandInsets({ edge: barEdgeFor(screenName), frameOn: frameOn, frameThickness: frame.thickness, barOn: barOn, bar: barFor(screenName) });
        return Edge.screenInsets(own, Config.screensOf("bar"), screenName);
    }
    readonly property var zeroInsets: ({ top: 0, right: 0, bottom: 0, left: 0 })
    function attachFor(screenName: string): var {
        return frameOn ? insetsFor(screenName) : zeroInsets;
    }
    function clearanceFor(screenName: string): var {
        return frameOn ? zeroInsets : insetsFor(screenName);
    }
    readonly property string dockEdge: DockJs.dockEdge(Config.get("dock.position", "bottom"), barEdge, barOn)
    function dockEdgeFor(screenName: string): string {
        return DockJs.dockEdge(Config.forScreen("dock", screenName, "position", "bottom"), barEdgeFor(screenName), barOn);
    }
    function dockReserveFor(screenName: string): real {
        return Config.get("dock.enabled", true) && !Config.forScreen("dock", screenName, "autoHide", true)
            ? DockJs.dockReserve(Config.forScreen("dock", screenName, "iconSize", 30), DockJs.dockLook(Config.forScreen("dock", screenName, "style", "auto"), frameOn), bar.margin) : 0;
    }
    readonly property real panelRadius: frameOn ? frame.radius : rounding.extraLarge

    readonly property var userThemes: Config.get("appearance.userThemes", ({}))
    property var scheme: null
    readonly property var fallback: light ? Palette.DEFAULT_LIGHT : Palette.DEFAULT_DARK
    function paletteFor(m: string): var {
        const fb = m === "light" ? Palette.DEFAULT_LIGHT : Palette.DEFAULT_DARK;
        if (colorSource === "preset")
            return Palette.readable(Palette.preset(Config.get("appearance.preset", "catppuccin"), m, userThemes), highContrast ? "aaa" : "aa");
        if (colorSource === "custom") {
            const a = Palette.validHex(Config.get("appearance.customColor", "#7fa9cc")) ?? "#7fa9cc";
            return Palette.readable(Palette.fromBase({
                bg: fb.m3surface, fg: fb.m3onSurface, accent: a,
                accent2: Palette.mix(a, fb.m3onSurface, 0.35),
                accent3: Palette.mix(a, fb.m3tertiary, 0.5), error: fb.m3error
            }), highContrast ? "aaa" : "aa");
        }
        return Palette.readable(Palette.fromScheme(scheme, fb, m), highContrast ? "aaa" : "aa");
    }
    readonly property string colorsKey: JSON.stringify(paletteFor(mode))
    readonly property var colors: JSON.parse(colorsKey)
    readonly property string deskKey: light ? JSON.stringify(paletteFor("dark")) : ""
    readonly property var deskColors: light ? JSON.parse(deskKey) : colors

    readonly property var transparency: {
        if (highContrast)
            return { enabled: false, base: 1, layers: style.transparency.layers };
        const over = Config.get("appearance.transparency", null);
        if (typeof over === "number")
            return { enabled: over < 1, base: over, layers: style.transparency.layers };
        return style.transparency;
    }
    function layer(c: color, depth: int): color {
        if (!transparency.enabled)
            return c;
        const base = Palette.glassAlpha(transparency.base, light);
        return Qt.alpha(c, depth > 0 ? Math.min(1, base + transparency.layers * depth) : base);
    }

    function tint(c: color): color {
        return transparency.enabled ? Qt.alpha(c, light ? 0.85 : Math.max(0.3, Math.min(0.75, transparency.base - 0.2))) : c;
    }

    readonly property string dateLang: Config.get("appearance.language", "vi")
    function fmtDate(d: date, pattern: string): string { return D.fmt(d, pattern, dateLang); }
    readonly property bool hour12: Config.get("time.hour12", String(Config.get("bar.clock.format", "hh:mm")).indexOf("AP") >= 0)
    function fmtHour(d: date): string {
        const h = d.getHours();
        return hour12 ? String((h + 11) % 12 + 1) : (h < 10 ? "0" : "") + h;
    }
    function ampm(d: date): string { return d.getHours() < 12 ? I18n.tr("SA") : I18n.tr("CH"); }
    function fmtTime(d: date, seconds: bool, withAmPm: var): string {
        const t = fmtHour(d) + Qt.formatDateTime(d, ":mm" + (seconds ? ":ss" : ""));
        return hour12 && withAmPm !== false ? t + " " + ampm(d) : t;
    }

    readonly property real fontScale: Config.get("appearance.font.scale", 1.0)
    property string systemFont: "sans-serif"
    property string systemMono: "monospace"
    readonly property string fontFamily: {
        const f = Config.get("appearance.font.family", "system");
        return f === "system" || f === "" ? systemFont : f;
    }
    readonly property string monoFamily: {
        const f = Config.get("appearance.font.mono", "system");
        return f === "system" || f === "" ? systemMono : f;
    }
    readonly property bool hasMaterialSymbols: Qt.fontFamilies().indexOf("Material Symbols Rounded") >= 0
    function fpx(n: real): int { return Math.round(n * uiScale * fontScale); }
    readonly property var fontSize: ({
        small: Math.round(style.font.size.small * fontScale),
        normal: Math.round(style.font.size.normal * fontScale),
        larger: Math.round(style.font.size.larger * fontScale),
        large: Math.round(style.font.size.large * fontScale),
        extraLarge: Math.round(style.font.size.extraLarge * fontScale)
    })

    readonly property real animScale: Styles.animScale(Config.get("appearance.animScale", 1.0), performance, reduceMotion)
    readonly property var curves: style.anim.curves
    function duration(name: string): int {
        return Math.round((style.anim.durations[name] ?? 400) * animScale);
    }

    Process {
        running: true
        command: Proc.run(["gsettings", "get", "org.gnome.desktop.interface", "font-name"])
        stdout: StdioCollector {
            onStreamFinished: {
                const f = Fonts.parseGtkFont(text);
                if (f) root.systemFont = f.family;
            }
        }
    }
    Process {
        running: true
        command: Proc.run(["gsettings", "get", "org.gnome.desktop.interface", "monospace-font-name"])
        stdout: StdioCollector {
            onStreamFinished: {
                const f = Fonts.parseGtkFont(text);
                if (f) root.systemMono = f.family;
            }
        }
    }

    FileView {
        path: Paths.colorsFile
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
        onLoaded: {
            try {
                root.scheme = JSON.parse(text());
            } catch (e) {
                console.warn("[sell] colors.json lỗi:", e);
            }
        }
        onLoadFailed: root.scheme = null
    }
}
