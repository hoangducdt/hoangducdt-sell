pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/login-look.js" as S
import "../lib/wallpaper.js" as W

Singleton {
    readonly property var opts: S.normalize(Config.get("sddm", S.DEFAULTS))
    readonly property string defaultBg: Quickshell.shellDir + "/assets/login/" + S.DEFAULT_BG
    function bgPath(background: string, screenName: string): string {
        if (background === "color") return "";
        const p = background === "wallpaper" ? (screenName ? Wallpaper.currentFor(screenName) : Wallpaper.current) : background === "file" ? opts.file : "";
        const k = W.kind(p);
        return k === "image" || k === "video" ? p : defaultBg;
    }
    function source(): var { const wall = Wallpaper.current; return S.backgroundSource(opts, wall, W.kind(wall), W.kind(opts.file)); }
    function set(key: string, value: var): void { Config.set("sddm." + key, value); }
    function setButton(key: string, on: bool): void { Config.set("sddm.buttons." + key, on); }
}
