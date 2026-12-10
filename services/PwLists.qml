pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Services.Pipewire

// PipeWire's node and link-group lists for the services (Audio, Privacy, Equalizer), copied by signal
// handlers instead of bound. When the shell stops (`qs kill`, reload) Quickshell interrupts JavaScript,
// destroys the windows, runs the event loop once more and only then destroys the singletons: a binding
// that re-evaluates in between cannot run and yields undefined ("Unable to assign [undefined] to …"),
// while a handler simply does not run. PipeWire still delivers changes then (a stream appearing or
// going away), so services read these copies, which stay put. Rules for services: read the lists from
// here, never `Pipewire.nodes.values` / `Pipewire.linkGroups.values` in a binding, and keep every
// PipeWire object whose properties a binding reads bound by a PwObjectTracker of the same service
// (docs/4.17-teardown-warnings.md).
Singleton {
    id: root

    property var nodes: []
    property var linkGroups: []

    Component.onCompleted: {
        nodes = Pipewire.nodes.values;
        linkGroups = Pipewire.linkGroups.values;
    }
    Connections {
        target: Pipewire.nodes
        function onValuesChanged(): void { root.nodes = Pipewire.nodes.values; }
    }
    Connections {
        target: Pipewire.linkGroups
        function onValuesChanged(): void { root.linkGroups = Pipewire.linkGroups.values; }
    }
}
