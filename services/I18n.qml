pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/i18n.js" as T

Singleton {
    readonly property string lang: Config.get("appearance.language", "vi")
    readonly property var langs: T.LANGS
    function tr(s: string): string { return T.tr(s, lang); }
    function english(s: string): string { return T.tr(s, "en"); }
}
