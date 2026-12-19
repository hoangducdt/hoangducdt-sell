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

// 6.157.6: the account (docs/6.157.6-account.md; lib/account.js) — Settings → Màn đăng nhập → "Tài khoản".
// Read while the tab shows; the password / name / shell changed by passwd, chfn, chsh in a terminal (they
// ask the password), the automatic login through the root helper (pkexec /usr/lib/hoangducdt/autologin).
Singleton {
    id: root

    property bool watching: false
    property var me: A.parsePasswd("")
    property var shellList: []
    property bool sddm: false           // SDDM is the display manager (the automatic login is its own)
    property bool helper: false
    property var auto: A.autologin("")
    property var sessionList: []
    property string error: ""
    readonly property bool busy: runner.running

    onWatchingChanged: if (watching) reader.rerun()
    function refresh(): void { reader.rerun(); }

    function term(argv: var): void {
        Quickshell.execDetached(Mt.inTerminal(Config.terminal(), I18n.tr("Xong — Enter để đóng cửa sổ này."), argv, L.terminalArgv));
    }
    function changePassword(): void { term(A.passwdArgv()); }
    function setName(name: string): bool { const a = A.chfnArgv(name); if (a) term(a); return a !== null; }
    function setShell(path: string): bool { const a = A.chshArgv(path, shellList); if (a) term(a); return a !== null; }
    // "" = off
    function setAutologin(session: string): string {
        if (!helper) return I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh");
        const a = A.autologinArgv(session, sessionList);
        if (!a || runner.running) return "";
        error = "";
        runner.command = a;
        runner.running = true;
        return "";
    }

    RerunProcess {
        id: reader
        command: ["sh", "-c",
            'echo @@PASSWD; getent passwd "$(id -un)"; echo @@SHELLS; cat /etc/shells 2>/dev/null; '
            + 'echo @@DM; readlink /etc/systemd/system/display-manager.service 2>/dev/null; [ -x "$1" ] && echo helper; '
            + 'echo @@SDDM; for f in /usr/lib/sddm/sddm.conf.d/*.conf /etc/sddm.conf.d/*.conf /etc/sddm.conf; do [ -r "$f" ] && { echo "@@FILE $f"; cat "$f"; }; done; '
            + 'echo @@SESSIONS; ls "$2" 2>/dev/null; true', "sh", A.HELPER, A.SESSIONS]
        stdout: StdioCollector {
            onStreamFinished: {
                // (the sddm part has "@@FILE …" lines of its own: cut before the sections are split)
                const i = text.indexOf("@@SDDM\n"), j = text.indexOf("@@SESSIONS\n");
                const s = O.sections(text.slice(0, i) + text.slice(j));
                root.me = A.parsePasswd(s.PASSWD);
                root.shellList = A.shells(s.SHELLS, root.me.shell);
                root.sddm = /\/sddm\.service$/m.test(s.DM || "");
                root.helper = /^helper$/m.test(s.DM || "");
                root.auto = A.autologin(i >= 0 && j > i ? text.slice(i + 7, j) : "");
                root.sessionList = A.sessions(s.SESSIONS);
            }
        }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: runErr }
        onExited: code => {
            if (code !== 0 && code !== 126) root.error = runErr.text.trim().split("\n").pop() || ("autologin: " + code);
            root.refresh();
        }
    }
    // passwd / chfn / chsh run in a terminal: what they changed shows a moment later
    Timer {
        interval: 4000
        repeat: true
        running: root.watching
        onTriggered: root.refresh()
    }
}
