pragma Singleton
import QtQuick
import QtMultimedia
import Quickshell
import qs.config

// UI sound effects (assets/sounds — see CREDITS.md).
// Sounds.play("click" | "toggle" | "switch" | "connect" | "disconnect" | "powerOn" | "powerOff" | "notification" | "swoosh" | "tick")
Singleton {
    id: root

    readonly property bool enabled: Config.get("sounds.enabled", true)
    readonly property real volume: Math.max(0, Math.min(1, Config.get("sounds.volume", 0.5)))
    readonly property var files: ({
        click: "click.wav", toggle: "toggle.wav", switch: "switch.wav", connect: "connect.wav",
        disconnect: "disconnect.wav", powerOn: "power_on.wav", powerOff: "power_off.wav",
        notification: "notification.wav", swoosh: "swoosh.wav", tick: "tick.wav"
    })
    property var effects: ({})
    property real lastAt: 0
    property real lastNotifAt: 0

    function play(name: string): void {
        if (!enabled || !files[name]) return;
        // Avoid stacked sounds (e.g. a switch click + its power sound) and notification floods.
        const now = Date.now();
        if (now - lastAt < 120) return;
        if (name === "notification" && now - lastNotifAt < 1000) return;
        lastAt = now;
        if (name === "notification") lastNotifAt = now;
        let fx = effects[name];
        if (!fx) {
            fx = sfx.createObject(root, { source: "file://" + Quickshell.shellDir + "/assets/sounds/" + files[name] });
            effects[name] = fx;
        }
        fx.volume = volume;
        fx.play();
    }

    Component {
        id: sfx
        SoundEffect {}
    }
}
