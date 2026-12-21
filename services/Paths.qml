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

    readonly property string appName: "hoangducdt"
    readonly property string configDir: configHome + "/" + appName
    readonly property string stateDir: stateHome + "/" + appName
    readonly property string cacheDir: cacheHome + "/" + appName
    readonly property string configFile: configDir + "/config.json"
    readonly property string colorsFile: stateDir + "/colors.json"
    readonly property string runtimeDir: Quickshell.env("XDG_RUNTIME_DIR") || cacheDir + "/run"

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
        Quickshell.execDetached(["sh", "-c", 'mkdir -p "$1" && chmod 700 "$1"', "sh", stateDir]);
        if (!Quickshell.env("XDG_RUNTIME_DIR")) Quickshell.execDetached(["mkdir", "-p", "-m", "700", runtimeDir]);
    }
}
