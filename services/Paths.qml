pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

Singleton {
    id: root
    readonly property string home: Quickshell.env("HOME")
    readonly property string configHome: Quickshell.env("XDG_CONFIG_HOME") || home + "/.config"
    readonly property string stateHome: Quickshell.env("XDG_STATE_HOME") || home + "/.local/state"
    readonly property string cacheHome: Quickshell.env("XDG_CACHE_HOME") || home + "/.cache"
    readonly property string dataHome: Quickshell.env("XDG_DATA_HOME") || home + "/.local/share"

    // Shell name: run as `qs -c hoangducdt`; data in ~/.config|.local/state|.cache/hoangducdt
    // (scripts/link.sh moves the old ".../sell" dirs and leaves symlinks behind).
    readonly property string appName: "hoangducdt"
    readonly property string configDir: configHome + "/" + appName
    readonly property string stateDir: stateHome + "/" + appName
    readonly property string cacheDir: cacheHome + "/" + appName
    readonly property string configFile: configDir + "/config.json"
    readonly property string colorsFile: stateDir + "/colors.json"
    // per-session files (lock flag, recordings in progress, sockets): the session's runtime dir, else
    // a folder of this user's (0700) — never a guessable name in /tmp another user could make first
    readonly property string runtimeDir: Quickshell.env("XDG_RUNTIME_DIR") || cacheDir + "/run"

    // login name and full name (passwd GECOS; the login name when it is empty)
    readonly property string user: Quickshell.env("USER") || home.split("/").pop()
    property string realName: ""
    readonly property string displayName: realName || user
    Process {
        running: true
        command: ["sh", "-c", 'getent passwd "$(id -un)" | cut -d: -f5 | cut -d, -f1']
        stdout: StdioCollector { onStreamFinished: root.realName = text.trim() }
    }

    Component.onCompleted: {
        Quickshell.execDetached(["mkdir", "-p", configDir, cacheDir]);
        // AI history, clipboard, backups live here: this user only
        Quickshell.execDetached(["sh", "-c", 'mkdir -p "$1" && chmod 700 "$1"', "sh", stateDir]);
        if (!Quickshell.env("XDG_RUNTIME_DIR")) Quickshell.execDetached(["mkdir", "-p", "-m", "700", runtimeDir]);
    }
}
