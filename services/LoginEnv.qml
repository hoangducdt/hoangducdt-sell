pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/loginenv.js" as E
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property var delta: ({})
    property real readAt: 0
    property var waiting: []

    function refresh(): void {
        if (probe.running || Date.now() - readAt < E.MAX_AGE) return;
        readAt = Date.now();
        probe.running = true;
    }
    function launch(spec: var): void {
        if (E.launchNow(readAt, Date.now(), probe.running)) { start(spec); return; }
        waiting = waiting.concat([spec]);
        if (!probe.running) { readAt = Date.now(); probe.running = true; }
        launchWait.restart();
    }
    function start(spec: var): void {
        const fpsAll = GameHud.cfg.enabled && GameHud.cfg.layerMode === "all";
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

        command: Proc.run(E.loginCommand(Quickshell.env("SHELL")))
        stdout: StdioCollector {
            onStreamFinished: {
                const env = E.parseEnv0(text);
                if (Object.keys(env).length) root.delta = E.envDelta(env, k => Quickshell.env(k));
                root.flush();
            }
        }
    }
    Timer {
        id: launchWait
        interval: E.LAUNCH_WAIT
        onTriggered: root.flush()
    }
    Timer {
        running: probe.running
        interval: 10000
        onTriggered: probe.running = false
    }
}
