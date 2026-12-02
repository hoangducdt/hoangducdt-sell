pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/i18n.js" as T

// UI language (appearance.language: vi | en | zh). I18n.tr("chuỗi tiếng Việt") → translated
// text; bindings that call it re-evaluate when the language changes.
Singleton {
    readonly property string lang: Config.get("appearance.language", "vi")
    readonly property var langs: T.LANGS
    function tr(s: string): string { return T.tr(s, lang); }
}
