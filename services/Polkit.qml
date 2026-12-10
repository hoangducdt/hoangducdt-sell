pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Services.Polkit

// Polkit authentication agent. The password only goes to flow.submit(); never logged.
Singleton {
    id: root

    readonly property bool active: agent.isActive
    readonly property var flow: agent.flow
    property string error: ""

    function submit(response: string): void {
        if (agent.flow) agent.flow.submit(response);
    }
    function cancel(): void {
        if (agent.flow) agent.flow.cancelAuthenticationRequest();
        error = "";
    }

    PolkitAgent {
        id: agent
        onAuthenticationRequestStarted: root.error = ""
    }

    Connections {
        target: agent.flow
        function onAuthenticationFailed() {
            root.error = agent.flow?.supplementaryMessage || I18n.tr("Sai mật khẩu, thử lại.");
        }
        function onAuthenticationSucceeded() { root.error = ""; }
        function onAuthenticationRequestCancelled() { root.error = ""; }
    }
}
