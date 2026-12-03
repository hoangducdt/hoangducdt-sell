import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import Quickshell.Services.Notifications
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/notifs.js" as Nf

StyledRect {
    id: root


    required property Notification modelData
    readonly property bool critical: modelData.urgency === NotificationUrgency.Critical
    readonly property string appLabel: Notifs.nameOf(modelData.appName, modelData.desktopEntry)
    readonly property string iconSrc: Notifs.iconOf(modelData.image, modelData.appIcon, modelData.desktopEntry)
    property bool hovered: hover.hovered

    implicitWidth: 400
    implicitHeight: content.implicitHeight + Theme.padding.large * 2
    // On the drawer's own surface, as the other panels' content (no card of its own); a critical one
    // keeps its colour; under another toast: a thin line between them
    property bool divider: false
    radius: Theme.rounding.large
    color: critical ? Theme.colors.m3errorContainer : "transparent"
    Rectangle {
        visible: root.divider && !root.critical
        anchors { left: parent.left; right: parent.right; top: parent.top; leftMargin: Theme.padding.large; rightMargin: Theme.padding.large }
        height: 1
        color: Theme.colors.m3outlineVariant
    }

    // Slide in from the right (transform, since the layout owns x)
    property bool shownIn: false
    Component.onCompleted: shownIn = true
    readonly property string fromSide: Config.get("notifications.position", "top-right").split("-")[1] ?? "right"
    transform: [
        Translate {
            x: root.shownIn ? 0 : root.fromSide === "left" ? -root.width - 20 : root.fromSide === "right" ? root.width + 20 : 0

            Behavior on x {
                Anim { kind: "spatial" }
            }
        },
        // swipe sideways to dismiss (lib/notifs.js swipe): follows the pointer, then flies out or springs back
        Translate { x: root.dragX }
    ]
    property real dragX: 0
    property bool leaving: false
    opacity: 1 - Math.min(0.7, Math.abs(dragX) / width)
    Behavior on dragX {
        enabled: !swipeDrag.active
        Anim { kind: "spatial" }
    }
    DragHandler {
        id: swipeDrag
        target: null
        yAxis.enabled: false
        enabled: !root.leaving
        onTranslationChanged: if (active) root.dragX = translation.x
        onActiveChanged: {
            if (active) return;
            if (Nf.swipe(root.dragX, centroid.velocity.x, root.width) === "dismiss") {
                root.leaving = true;
                root.dragX = (root.dragX < 0 ? -1 : 1) * (root.width + 40);
                leave.start();
            } else root.dragX = 0;
        }
    }
    Timer { id: leave; interval: 220; onTriggered: root.modelData.dismiss() }

    HoverHandler {
        id: hover
    }

    readonly property int lifetime: Notifs.timeoutFor(modelData)
    Timer {
        running: root.lifetime > 0 && !root.hovered
        interval: root.lifetime
        onTriggered: Notifs.expireToast(root.modelData)
    }
    // Right click: dismiss · middle click: dismiss every popup
    TapHandler {
        acceptedButtons: Qt.RightButton
        onTapped: root.modelData.dismiss()
    }
    TapHandler {
        acceptedButtons: Qt.MiddleButton
        onTapped: Notifs.dismissToasts()
    }

    TapHandler {
        onTapped: {
            const def = root.modelData.actions.find(a => a.identifier === "default");
            if (def) def.invoke();
            root.modelData.dismiss();
        }
    }

    ColumnLayout {
        id: content

        anchors.fill: parent
        anchors.margins: Theme.padding.large
        spacing: Theme.spacing.small

        RowLayout {
            spacing: Theme.spacing.normal

            StyledRect {
                Layout.alignment: Qt.AlignTop
                implicitWidth: 42
                implicitHeight: 42
                radius: Theme.rounding.full
                color: Theme.tint(Theme.colors.m3secondaryContainer)
                clip: true

                // a picture fills the disc, a theme icon sits in it; none found: the bell
                readonly property bool picture: root.iconSrc !== "" && !root.iconSrc.startsWith("image://icon/") && !/\/icons\//.test(root.iconSrc)
                IconImage {
                    anchors.fill: parent
                    visible: parent.picture
                    source: parent.picture ? root.iconSrc : ""
                }
                IconImage {
                    anchors.centerIn: parent
                    implicitSize: 24
                    visible: root.iconSrc !== "" && !parent.picture
                    source: parent.picture ? "" : root.iconSrc
                }
                MaterialIcon {
                    anchors.centerIn: parent
                    visible: root.iconSrc === ""
                    icon: root.critical ? "release_alert" : "notifications"
                    fallback: "󰂚"
                    color: Theme.colors.m3onSecondaryContainer
                }
            }

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 2

                RowLayout {
                    Layout.fillWidth: true

                    StyledText {
                        Layout.fillWidth: true
                        text: root.modelData.summary || root.appLabel
                        font.weight: Font.DemiBold
                        size: "larger"
                    }
                    StyledText {
                        text: root.appLabel
                        size: "small"
                        color: Theme.colors.m3onSurfaceVariant
                    }
                    IconButton {
                        icon: "close"
                        fallback: "󰅖"
                        padding: 0
                        onClicked: root.modelData.dismiss()
                    }
                }
                StyledText {
                    Layout.fillWidth: true
                    visible: text !== ""
                    // Strip remote images (tracking pixels) from untrusted markup.
                    text: root.modelData.body.replace(/<img[^>]*>/gi, "")
                    textFormat: Text.StyledText
                    wrapMode: Text.Wrap
                    maximumLineCount: 5
                    color: Theme.colors.m3onSurfaceVariant
                    onLinkActivated: link => {
                        if (/^https?:\/\//i.test(link)) Qt.openUrlExternally(link);
                    }
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            visible: actionsRepeater.count > 0
            spacing: Theme.spacing.small

            Repeater {
                id: actionsRepeater

                model: root.modelData.actions.filter(a => a.identifier !== "default")

                StyledRect {
                    required property var modelData
                    Layout.fillWidth: true
                    implicitHeight: actionText.implicitHeight + Theme.padding.normal * 2
                    radius: Theme.rounding.full
                    color: Theme.tint(Theme.colors.m3secondaryContainer)

                    StyledText {
                        id: actionText
                        anchors.centerIn: parent
                        text: parent.modelData.text
                        color: Theme.colors.m3onSecondaryContainer
                    }
                    StateLayer {
                        onActivated: parent.modelData.invoke()
                    }
                }
            }
        }
    }
}
