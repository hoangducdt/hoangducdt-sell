pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Bluetooth
import qs.config
import "../lib/btagent.js" as Ba
import "../lib/proc.js" as Proc

// BlueZ pairing agent: a long-running `bluetoothctl` registered as the default
// agent. Prompts (confirm passkey, PIN, passkey entry, authorize) become `pending`
// and are answered through stdin. Typed codes are never logged.
Singleton {
    id: root

    readonly property bool enabled: Config.get("bluetooth.agent", true) && !!Bluetooth.defaultAdapter
    property var pending: null     // { kind, passkey?, service?, code?, device }
    property string rest: ""
    readonly property bool active: pending !== null
    onEnabledChanged: proc.running = enabled
    Component.onCompleted: proc.running = enabled

    // Device being paired, from BlueZ state only (never from bluetoothctl text).
    function deviceName(): string {
        const d = Bluetooth.devices.values.find(x => x.pairing);
        return d ? (d.name || d.address) : I18n.tr("Thiết bị Bluetooth");
    }
    // Pairing prompts are only plausible while we pair a device or are discoverable.
    function pairingPlausible(): bool {
        return Bluetooth.devices.values.some(x => x.pairing) || !!Bluetooth.defaultAdapter?.discoverable;
    }
    // Service authorisation comes from a paired device that is connecting/connected.
    function servicePlausible(): bool {
        return Bluetooth.devices.values.some(x => x.paired && (x.connected || x.state === BluetoothDeviceState.Connecting));
    }
    // A visible device whose name could forge bluetoothctl output disables prompts.
    readonly property bool spoofRisk: Bluetooth.devices.values.some(x => Ba.suspiciousName(x.name) || Ba.suspiciousName(x.deviceName))
    function respond(value: var): bool {
        if (!pending) return false;
        if (pending.kind === "display") { pending = null; return true; }
        const s = Ba.answer(pending, value);
        if (s === null) return false;
        proc.write(s);
        pending = null;
        return true;
    }
    function reject(): void {
        if (!pending) return;
        if (pending.kind === "pin" || pending.kind === "passkey") {
            // Empty entry makes bluetoothctl reject the request.
            proc.write("\n");
        } else if (pending.kind !== "display") {
            proc.write("no\n");
        }
        pending = null;
    }

    Process {
        id: proc
        command: Proc.guarded(["bluetoothctl"])
        stdinEnabled: true
        onStarted: {
            since = Date.now();
            root.rest = "";
            write("agent KeyboardDisplay\n");
            write("default-agent\n");
        }
        stdout: SplitParser {
            splitMarker: ""
            onRead: data => {
                if (data.includes("Default agent request successful")) {
                    console.info("BtAgent: registered as default pairing agent");
                    restart.failures = 0; // healthy: reset backoff only once registration worked
                }
                else if (data.includes("Failed to register agent") || data.includes("No agent is registered")) console.warn("BtAgent: agent registration failed");
                const r = Ba.feed(root.rest, data);
                root.rest = r.rest;
                for (const ev of r.events) {
                    if (ev.kind !== "cancel" && root.spoofRisk) {
                        console.warn("BtAgent: a nearby device has a suspicious name, ignoring prompts");
                        continue;
                    }
                    if (ev.kind === "service" ? !root.servicePlausible() : (ev.kind !== "cancel" && !root.pairingPlausible())) {
                        console.warn("BtAgent: ignored unexpected " + ev.kind + " prompt");
                        continue;
                    }
                    const m = Ba.merge(root.pending, ev);
                    if (m.reject) {
                        console.warn("BtAgent: conflicting prompts, rejecting");
                        // Answer what bluetoothctl shows now: the new prompt.
                        proc.write(Ba.rejectReply(ev));
                    }
                    if (m.changed) {
                        root.pending = m.pending;
                        if (m.pending) timeout.restart(); else timeout.stop();
                    }
                }
            }
        }
        // (3 s, doubling, 5 in a row; a run that lasted counts from zero again — lib/proc.js restartPlan)
        property real since: 0
        onExited: {
            root.pending = null;
            if (!root.enabled) return;
            const r = Proc.restartPlan({ fails: restart.failures, since: since }, Date.now(), { base: 3000, cap: 48000, max: 5 });
            restart.failures = r.fails;
            if (r.delay >= 0) { restart.interval = r.delay; restart.start(); }
        }
    }
    Timer {
        id: restart
        property int failures: 0
        onTriggered: proc.running = root.enabled
    }
    // BlueZ gives up on unanswered requests; drop stale prompts.
    Timer {
        id: timeout
        interval: 60000
        onTriggered: root.pending = null
    }
}
