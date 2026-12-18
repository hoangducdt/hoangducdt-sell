pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.config
import "../lib/syscfg.js" as S
import "../lib/onedrive.js" as O
import "../lib/maintenance.js" as Mt
import "../lib/launcher.js" as L

// 6.157.11: the system language, the console keyboard, Secure Boot's state, system services (docs/6.157.11-system.md;
// lib/syscfg.js) — Settings → Ngày giờ & khởi động → "Hệ thống". Read while shown; localectl / systemctl ask for
// authentication through polkit themselves (the shell's agent shows it); locale-gen runs with sudo in a terminal.
Singleton {
    id: root

    property bool watching: false
    property var status: S.parseStatus("")
    property var generated: []
    property var sb: S.secureBoot("")
    property var services: ({})
    property string error: ""
    readonly property bool busy: runner.running

    onWatchingChanged: if (watching) reader.rerun()
    function run(argv: var): void {
        if (!argv || runner.running) return;
        error = "";
        runner.command = argv;
        runner.running = true;
    }
    function setLocale(loc: string): void { run(S.setLocaleArgv(loc, generated)); }
    function setKeymap(k: string): void { run(S.keymapArgv(k)); }
    function setService(unit: string, on: bool): void { run(S.serviceArgv(unit, on)); }
    function genLocale(loc: string): void {
        const a = S.genLocaleArgv(loc);
        if (a) Quickshell.execDetached(Mt.inTerminal(Config.terminal(), I18n.tr("Xong — Enter để đóng cửa sổ này."), a, L.terminalArgv));
    }

    RerunProcess {
        id: reader
        command: ["sh", "-c", 'echo @@STATUS; localectl status 2>/dev/null; echo @@LOCALES; localectl list-locales 2>/dev/null; '
            + 'echo @@SB; e=/sys/firmware/efi; [ -d $e ] && echo uefi; for v in SecureBoot SetupMode; do f=$e/efivars/$v-8be4df61-93ca-11d2-aa0d-00e098032b8c; '
            + '[ -r "$f" ] && echo "$v $(od -An -tu1 -j4 -N1 "$f" | tr -d " ")"; done; echo @@SERVICES; systemctl show -p Id,LoadState,ActiveState,UnitFileState "$@" 2>/dev/null; true', "sh"]
            .concat(S.SERVICES.map(s => s.unit))
        stdout: StdioCollector {
            onStreamFinished: {
                const s = O.sections(text);
                root.status = S.parseStatus(s.STATUS);
                root.generated = S.locales(s.LOCALES);
                root.sb = S.secureBoot(s.SB);
                root.services = S.parseServices(s.SERVICES);
            }
        }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: runErr }
        onExited: code => {
            // (a cancelled password: "Access denied" / "Interactive authentication required" — nothing changed)
            const e = runErr.text.trim().split("\n").pop();
            if (code !== 0 && !/denied|authentication/i.test(e)) root.error = e || ("exit " + code);
            reader.rerun();
        }
    }
    // (a terminal's locale-gen ends whenever the person is done: read again now and then)
    Timer { interval: 5000; repeat: true; running: root.watching; onTriggered: reader.rerun() }
}
