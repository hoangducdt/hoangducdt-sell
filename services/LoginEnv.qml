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
    property var opening: ({})

    function refresh(): void {
        if (probe.running || Date.now() - readAt < E.MAX_AGE) return;
        readAt = Date.now();
        probe.running = true;
    }
    function launch(spec: var): void {
        const game = E.steamGame(spec.command);
        if (game) {
            ShellState.osdText("sports_esports", I18n.tr("Đang mở game"), "Steam");
            if (E.stillOpening(root.opening, game, Date.now(), Niri.windows)) return;
            root.opening = E.openingWith(root.opening, game, Date.now(), Niri.windows);
        }
        if (E.launchNow(readAt, Date.now(), probe.running)) { start(spec); return; }
        waiting = waiting.concat([spec]);
        if (!probe.running) { readAt = Date.now(); probe.running = true; }
        launchWait.restart();
    }
    function start(spec: var): void {
        Quickshell.execDetached(Object.assign({}, spec, { command: E.launchCommand(spec.command), environment: root.delta }));
    }
    function flush(): void {
        launchWait.stop();
        const w = waiting;
        waiting = [];
        for (const s of w) start(s);
    }

    Component.onCompleted: refresh()

    Connections {
        target: Niri
        function onWindowsChanged() { if (Object.keys(root.opening).length) root.opening = E.openingAfter(root.opening, Niri.windows); }
    }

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
