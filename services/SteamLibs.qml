pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.config
import "../lib/steamlibs.js" as S
import "../lib/games.js" as G

// 6.157.10: Steam's game libraries (docs/6.157.10-steam-libraries.md; lib/steamlibs.js) — Settings → Gaming →
// "Thư viện Steam", only when Steam is installed. Both libraryfolders.vdf copies edited together through
// app-cfg-write.sh (checked, backed up), only while Steam is not running.
Singleton {
    id: root

    readonly property string steamDir: Paths.home + "/.local/share/Steam"
    property bool installed: false
    property bool steamRunning: false
    property bool watching: false
    readonly property var libs: S.libraries(G.parseVdf(store.text("steam-libs")))
    readonly property alias message: store.message
    readonly property alias messageOk: store.messageOk
    property string error: ""
    readonly property bool busy: store.busy || prep.running

    onWatchingChanged: if (watching) refresh()
    function refresh(): void { if (!installed) return; store.load("steam-libs"); store.load("steam-libs-config"); probe.rerun(); }

    // the same change in both copies (a copy Steam has not made: left out)
    function _edit(fn: var): void {
        for (const k of ["steam-libs", "steam-libs-config"]) {
            if (!store.exists[k]) continue;
            store.edit(k, t => { const r = fn(G.parseVdf(t)); return r ? S.dump(r) : t; });
        }
    }
    // → "" when started, else why not
    function addFolder(path: string): string {
        if (steamRunning) return I18n.tr("Steam đang chạy — thoát Steam rồi thử lại (Steam ghi đè tệp khi thoát)");
        if (!S.pathOk(path)) return I18n.tr("Thư mục không hợp lệ");
        if (libs.some(l => l.path === path.replace(/\/+$/, ""))) return I18n.tr("Đã có trong danh sách");
        error = "";
        prep.path = path.replace(/\/+$/, "");
        prep.command = [Quickshell.shellDir + "/scripts/steam-lib-prep.sh", prep.path];
        prep.running = true;
        return "";
    }
    function removeFolder(path: string): string {
        if (steamRunning) return I18n.tr("Steam đang chạy — thoát Steam rồi thử lại (Steam ghi đè tệp khi thoát)");
        const lib = libs.find(l => l.path === path);
        if (!lib || lib.key === "0") return "";
        if (lib.apps > 0) return I18n.tr("Thư viện còn game — gỡ hoặc chuyển game sang thư viện khác trong Steam trước");
        _edit(r => S.remove(r, path));
        return "";
    }

    CfgStore {
        id: store
        files: ({ "steam-libs": root.steamDir + "/" + S.FILES[0], "steam-libs-config": root.steamDir + "/" + S.FILES[1] })
        writeCommand: (k, md5) => [Quickshell.shellDir + "/scripts/app-cfg-write.sh", k, "--expect", md5]
        displayName: k => files[k].replace(Paths.home, "~")
    }
    Process {
        running: true
        command: ["sh", "-c", '[ -d "$1/steamapps" ]', "sh", root.steamDir]
        onExited: code => { root.installed = code === 0; if (root.watching) root.refresh(); }
    }
    RerunProcess {
        id: probe
        command: ["sh", "-c", "pgrep -x steam >/dev/null || pgrep -x steamwebhelper >/dev/null"]
        onExited: code => root.steamRunning = code === 0
    }
    Process {
        id: prep
        property string path: ""
        stdout: StdioCollector { id: prepOut }
        stderr: StdioCollector { id: prepErr }
        onExited: code => {
            const p = code === 0 ? S.prep(prepOut.text) : null;
            if (!p) { root.error = code === 75 ? I18n.tr("Steam đang chạy — thoát Steam rồi thử lại (Steam ghi đè tệp khi thoát)") : (prepErr.text.trim().split("\n").pop() || ("steam-lib-prep: " + code)); return; }
            const path = prep.path;
            root._edit(r => S.add(r, path, p.contentid, p.size));
        }
    }
    Timer { interval: 5000; repeat: true; running: root.watching && root.installed; onTriggered: probe.rerun() }
}
