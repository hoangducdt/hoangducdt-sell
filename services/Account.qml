pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.config
import "../lib/account.js" as A
import "../lib/sections.js" as O
import "../lib/maintenance.js" as Mt
import "../lib/launcher.js" as L

Singleton {
    id: root

    property bool watching: false
    property var me: A.parsePasswd("")
    property var shellList: []

    onWatchingChanged: if (watching) reader.rerun()
    function refresh(): void { reader.rerun(); }

    function term(argv: var): void {
        Quickshell.execDetached(Mt.inTerminal(Config.terminal(), I18n.tr("Xong — Enter để đóng cửa sổ này."), argv, L.terminalArgv));
    }
    function changePassword(): void { term(A.passwdArgv()); }
    function setName(name: string): bool { const a = A.chfnArgv(name); if (a) term(a); return a !== null; }
    function setShell(path: string): bool { const a = A.chshArgv(path, shellList); if (a) term(a); return a !== null; }

    RerunProcess {
        id: reader
        command: ["sh", "-c", 'echo @@PASSWD; getent passwd "$(id -un)"; echo @@SHELLS; cat /etc/shells 2>/dev/null; true']
        stdout: StdioCollector {
            onStreamFinished: {
                const s = O.sections(text);
                root.me = A.parsePasswd(s.PASSWD);
                root.shellList = A.shells(s.SHELLS, root.me.shell);
            }
        }
    }
    Timer {
        interval: 4000
        repeat: true
        running: root.watching
        onTriggered: root.refresh()
    }
}
