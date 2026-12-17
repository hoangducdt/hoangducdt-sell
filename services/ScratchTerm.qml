pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/scratchterm.js" as T
import "../lib/proc.js" as Proc

// 6.25: drop-down terminal (kitty quick-access-terminal, lib/scratchterm.js): toggle() shows / hides it
// (IPC scratchterm.toggle, a hot corner). Without kitty ≥ 0.42 a notification says so.
Singleton {
    id: root

    function toggle(): void {
        if (proc.running) return;
        proc.command = Proc.run(T.argv(Config.get("scratchTerminal", ({}))));
        proc.running = true;
    }
    Process {
        id: proc
        stderr: StdioCollector { id: err }
        onExited: code => {
            if (T.missing(code, err.text))
                Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Terminal thả xuống"), I18n.tr("Cần kitty 0.42 trở lên (kitten quick-access-terminal)"), { icon: "utilities-terminal" }));
        }
    }
}
