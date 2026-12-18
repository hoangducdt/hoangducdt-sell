pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/loginenv.js" as E
import "../lib/proc.js" as Proc

// What the user's login shell adds to the environment (PATH of dotnetup / cargo…, DOTNET_ROOT…), passed
// to every app the shell launches (launch(): Apps.exec, the dock) — roadmap 2.4. Read at start; a launch
// more than a minute after the last read waits for a new one first (E.launchNow), so a login script changed
// meanwhile counts for that very launch — it was read only after it once, and the app started without it.
// Failure / timeout: the delta stays as it was (apps get the session's environment, as before).
Singleton {
    id: root

    property var delta: ({})
    property real readAt: 0
    // launches waiting for the read under way (Quickshell.execDetached specs, without environment)
    property var waiting: []

    function refresh(): void {
        if (probe.running || Date.now() - readAt < E.MAX_AGE) return;
        readAt = Date.now();
        probe.running = true;
    }
    // starts spec ({ command, workingDirectory }) with the login shell's environment
    function launch(spec: var): void {
        if (E.launchNow(readAt, Date.now(), probe.running)) { start(spec); return; }
        waiting = waiting.concat([spec]);
        if (!probe.running) { readAt = Date.now(); probe.running = true; }
        launchWait.restart();
    }
    function start(spec: var): void {
        const fpsAll = GameHud.cfg.enabled && GameHud.cfg.layerMode === "all";   // (as NiriConf's environment block)
        Quickshell.execDetached(Object.assign({}, spec, { environment: E.launchEnv(root.delta, fpsAll, Quickshell.env("SELL_FPS")) }));
    }
    function flush(): void {
        launchWait.stop();
        const w = waiting;
        waiting = [];
        for (const s of w) start(s);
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
                root.flush();   // (also when the read failed: its streams still close — Proc.run, 4.20.1)
            }
        }
    }
    // a slow login script: the launch goes on with the last environment
    Timer {
        id: launchWait
        interval: E.LAUNCH_WAIT
        onTriggered: root.flush()
    }
    // a login script waiting for input must not leave the probe running
    Timer {
        running: probe.running
        interval: 10000
        onTriggered: probe.running = false
    }
}
