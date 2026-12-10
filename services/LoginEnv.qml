pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/loginenv.js" as E
import "../lib/proc.js" as Proc

// What the user's login shell adds to the environment (PATH of dotnetup / cargo…, DOTNET_ROOT…), passed
// to every app the shell launches (Apps.exec) — roadmap 2.4. Read at start, again at most once a minute
// when an app is launched (a tool installed meanwhile is picked up without restarting the shell).
// Failure / timeout: the delta stays as it was (apps get the session's environment, as before).
Singleton {
    id: root

    property var delta: ({})
    property real readAt: 0

    function refresh(): void {
        if (probe.running || Date.now() - readAt < 60000) return;
        readAt = Date.now();
        probe.running = true;
    }

    Component.onCompleted: refresh()

    Process {
        id: probe

        // through sh (Proc.run): a $SHELL that cannot start still ends the probe (exit 127, streams closed — 4.20.1)
        command: Proc.run(E.loginCommand(Quickshell.env("SHELL")))
        stdout: StdioCollector {
            onStreamFinished: {
                const env = E.parseEnv0(text);
                if (Object.keys(env).length) root.delta = E.envDelta(env, k => Quickshell.env(k));
            }
        }
    }
    // a login script waiting for input must not leave the probe running
    Timer {
        running: probe.running
        interval: 10000
        onTriggered: probe.running = false
    }
}
