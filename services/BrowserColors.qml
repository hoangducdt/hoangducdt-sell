pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import "../lib/browsercolors.js" as B

Singleton {
    id: root

    readonly property bool vscodeOn: Config.get("appearance.export.vscode", false) === true
    readonly property bool firefoxOn: Config.get("appearance.export.firefox", false) === true
    readonly property string prevFile: Paths.stateDir + "/vscode-colors.json"
    property var prev: null
    property var profiles: []

    function apply(): void {
        if (root.vscodeOn || B.vscodePrevAny(root.prev)) { codeWire.apply(); codiumWire.apply(); ossWire.apply(); }
        lister.running = true;
    }
    function vsEdit(kind: string, t: string): string {
        const r = B.vscodeApply(t, root.vscodeOn ? B.vscodeColors(Theme.colors) : null, B.vscodePrevFor(root.prev, kind));
        return r === null ? t : r;
    }
    function vsWritten(kind: string): void {
        const next = B.vscodePrevSet(root.prev, kind, root.vscodeOn ? B.vscodeColors(Theme.colors) : null);
        if (JSON.stringify(next) === JSON.stringify(root.prev)) return;
        root.prev = next;
        prevView.setText(JSON.stringify(next) + "\n");
    }

    FileView {
        id: prevView
        path: root.prevFile
        printErrors: false
        onLoaded: { try { const v = JSON.parse(text()); root.prev = v && typeof v === "object" ? v : null; } catch (e) { root.prev = null; } }
    }
    AppWire { id: codeWire; kind: "vscode"; file: Paths.configHome + "/Code/User/settings.json"; needFile: true; edit: t => root.vsEdit("vscode", t); onWritten: root.vsWritten("vscode") }
    AppWire { id: codiumWire; kind: "vscodium"; file: Paths.configHome + "/VSCodium/User/settings.json"; needFile: true; edit: t => root.vsEdit("vscodium", t); onWritten: root.vsWritten("vscodium") }
    AppWire { id: ossWire; kind: "code-oss"; file: Paths.configHome + "/Code - OSS/User/settings.json"; needFile: true; edit: t => root.vsEdit("code-oss", t); onWritten: root.vsWritten("code-oss") }

    Process {
        id: lister
        command: ["sh", "-c", B.LIST_SH, "sh"].concat(B.roots(Paths.home, Paths.configHome))
        stdout: StdioCollector {
            onStreamFinished: {
                const list = B.profilesFrom(text);
                if (JSON.stringify(list) !== JSON.stringify(root.profiles)) root.profiles = list;
                if (root.firefoxOn && list.length && !css.running) {
                    css.command = ["sh", "-c", B.CSS_SH, "sh"].concat(list);
                    css.running = true;
                }
                for (let i = 0; i < wires.count; i++) wires.objectAt(i).apply();
            }
        }
    }
    Process {
        id: css
        stdinEnabled: true
        onStarted: { write(B.firefoxCss(Theme.colors)); stdinEnabled = false; }
        onExited: stdinEnabled = true
    }
    Instantiator {
        id: wires
        model: root.profiles
        delegate: Scope {
            id: prof
            required property string modelData
            function apply(): void { chrome.apply(); if (root.firefoxOn) userjs.apply(); }
            AppWire { id: chrome; kind: "firefox-chrome"; path: prof.modelData + "/chrome/userChrome.css"; file: path; needFile: !root.firefoxOn; edit: t => B.chromeImport(t, root.firefoxOn) }
            AppWire { id: userjs; kind: "firefox-userjs"; path: prof.modelData + "/user.js"; file: path; edit: t => B.userJs(t) }
        }
    }
}
