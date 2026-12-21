pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Services.Pipewire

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
