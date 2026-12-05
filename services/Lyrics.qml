pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/lyrics.js" as L

// Synced lyrics for the current track from lrclib.net. Fetched only while a
// view shows them (acquire/release) and when media.lyrics is on; only title/artist/length are sent.
Singleton {
    id: root

    property int users: 0
    function acquire(): void { users++; }
    function release(): void { users = Math.max(0, users - 1); }

    readonly property bool enabled: Config.get("media.lyrics", true)
    readonly property var p: Media.active
    readonly property string key: p ? (p.trackArtist ?? "") + "|" + (p.trackTitle ?? "") : ""
    property var lines: []
    property string plain: ""
    property string status: ""          // "" | loading | none | error
    property int index: -1
    property var cache: ({})
    property string loadedKey: ""

    onKeyChanged: fetchLater.restart()
    onUsersChanged: if (users > 0) fetchLater.restart()
    Timer { id: fetchLater; interval: 400; onTriggered: root.fetch() }

    function fetch(): void {
        if (!enabled || users === 0 || !p || !p.trackTitle || key === loadedKey) return;
        loadedKey = key;
        if (cache[key]) { lines = cache[key].lines; plain = cache[key].plain; status = lines.length || plain ? "" : "none"; return; }
        lines = []; plain = ""; index = -1; status = "loading";
        const k = key, artist = p.trackArtist ?? "", title = p.trackTitle ?? "", len = p.lengthSupported ? p.length : 0;
        get(L.queryUrl(artist, title, len), (ok, j) => {
            if (ok && j && (j.syncedLyrics || j.plainLyrics)) return done(k, j);
            get(L.searchUrl(artist, title), (ok2, arr) => {
                const hit = Array.isArray(arr) ? (arr.find(x => x.syncedLyrics) ?? arr.find(x => x.plainLyrics)) : null;
                done(k, hit);
            });
        });
    }
    function done(k: string, j: var): void {
        const entry = { lines: L.parseLrc(j?.syncedLyrics ?? ""), plain: j?.plainLyrics ?? "" };
        const c = Object.assign({}, cache); c[k] = entry; cache = c;
        if (k !== key) return;
        lines = entry.lines; plain = entry.plain;
        status = lines.length || plain ? "" : "none";
    }
    function get(url: string, cb: var): void {
        const x = new XMLHttpRequest();
        x.onreadystatechange = () => {
            if (x.readyState !== XMLHttpRequest.DONE) return;
            if (x.status !== 200) { cb(false, null); return; }
            try { cb(true, JSON.parse(x.responseText)); } catch (e) { cb(false, null); }
        };
        x.open("GET", url);
        x.setRequestHeader("User-Agent", "sell-shell (https://github.com)");
        x.send();
    }

    // Follow the playback position while shown.
    Timer {
        running: root.users > 0 && root.lines.length > 0 && (root.p?.isPlaying ?? false)
        interval: 250
        repeat: true
        onTriggered: { root.p?.positionChanged(); root.index = L.lineAt(root.lines, (root.p?.position ?? 0) + 0.2); }
    }
}
