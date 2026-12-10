pragma Singleton
import QtQuick
import Quickshell
import qs.components

// App configs editable from Settings: Claude Code settings.json / CLAUDE.md, starship.toml,
// config.fish, kitty.conf. Writes go through scripts/app-cfg-write.sh (backup + syntax check);
// queue, retry and messages: components/CfgStore.qml (shared with NiriCfg).
Singleton {
    id: root

    readonly property var files: ({
        claude: Paths.home + "/.claude/settings.json",
        claudemd: Paths.home + "/.claude/CLAUDE.md",
        starship: Quickshell.env("STARSHIP_CONFIG") || Paths.configHome + "/starship.toml",
        fish: Paths.configHome + "/fish/config.fish",
        kitty: Paths.configHome + "/kitty/kitty.conf"
    })
    readonly property alias texts: store.texts
    readonly property alias exists: store.exists
    readonly property alias message: store.message
    readonly property alias messageOk: store.messageOk
    readonly property alias messageKind: store.messageKey
    readonly property alias busy: store.busy

    function text(k: string): string { return store.text(k); }
    function edit(k: string, fn: var): void { store.edit(k, fn); }
    function reload(k: string): void { store.load(k); }

    CfgStore {
        id: store
        files: root.files
        // written only over the text the edit was made on (the shell's colours may write too)
        writeCommand: (k, md5) => [Quickshell.shellDir + "/scripts/app-cfg-write.sh", k, "--expect", md5]
        displayName: k => root.files[k].replace(Paths.home, "~")
    }
}
