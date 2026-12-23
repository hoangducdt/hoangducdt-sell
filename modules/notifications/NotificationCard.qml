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
    readonly property string device: Nf.phoneDevice(modelData.appName, modelData.desktopEntry, modelData.hints)
    readonly property string pic: Config.get("notifications.largeImages", true) ? Nf.picture(modelData.image) : ""
    property size picSize: Qt.size(0, 0)
    onPicChanged: picSize = Qt.size(0, 0)
    readonly property bool bigPic: pic !== "" && Nf.bigPicture(picSize.width, picSize.height)
    readonly property string iconSrc: bigPic ? Notifs.iconOf("", modelData.appIcon, modelData.desktopEntry)
                                             : Notifs.iconOf(modelData.image, modelData.appIcon, modelData.desktopEntry)
    readonly property string otp: Nf.otpCode(modelData.summary, modelData.body)
    property bool otpCopied: false
    property bool hovered: hover.hovered
    readonly property bool replying: reply.activeFocus || reply.text !== ""
    function sendReply(): void {
        const t = reply.text.trim();
        if (!t || !root.modelData.hasInlineReply) return;
        root.modelData.sendInlineReply(t);
        reply.text = "";
    }

    implicitWidth: 400
    implicitHeight: content.implicitHeight + Theme.padding.large * 2
    property bool divider: false
    radius: Theme.rounding.large
    color: critical ? Theme.colors.m3errorContainer : "transparent"
    Rectangle {
        visible: root.divider && !root.critical
        anchors { left: parent.left; right: parent.right; top: parent.top; leftMargin: Theme.padding.large; rightMargin: Theme.padding.large }
        height: 1
        color: Theme.colors.m3outlineVariant
    }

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

    readonly property int progress: Nf.progress(root.modelData.hints)
    readonly property int lifetime: Nf.running(root.modelData.hints) ? 0 : Notifs.timeoutFor(modelData)
    Timer {
        running: root.lifetime > 0 && !root.hovered && !root.replying
        interval: root.lifetime
        onTriggered: Notifs.expireToast(root.modelData)
    }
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

            NotifIcon {
                Layout.alignment: Qt.AlignTop
                source: root.iconSrc
                critical: root.critical
            }

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 2

                RowLayout {
                    Layout.fillWidth: true

                    StyledText {
                        Layout.fillWidth: true
                        text: root.modelData.summary || root.appLabel
                        wrapMode: Text.Wrap
                        maximumLineCount: 2
                        font.weight: Font.DemiBold
                        size: "larger"
                    }
                    MaterialIcon {
                        visible: root.device !== ""
                        icon: "smartphone"
                        font.pixelSize: 14
                        color: Theme.colors.m3onSurfaceVariant
                    }
                    StyledText {
                        text: root.device || root.appLabel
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
                    text: Nf.safeBody(root.modelData.body)
                    textFormat: Text.StyledText
                    wrapMode: Text.Wrap
                    maximumLineCount: 5
                    color: Theme.colors.m3onSurfaceVariant
                    onLinkActivated: link => {
                        if (/^https?:\/\//i.test(link)) Qt.openUrlExternally(link);
                    }
                }
                Image {
                    id: picture
                    Layout.fillWidth: true
                    Layout.preferredHeight: root.bigPic ? Math.min(160, width * root.picSize.height / Math.max(1, root.picSize.width)) : 0
                    visible: root.bigPic
                    source: root.pic
                    asynchronous: true
                    cache: false
                    sourceSize.width: root.picSize.width > 0 ? Math.min(640, root.picSize.width) : -1
                    onStatusChanged: if (status === Image.Ready && root.picSize.width === 0) root.picSize = Qt.size(implicitWidth, implicitHeight)
                    fillMode: Image.PreserveAspectFit
                    horizontalAlignment: Image.AlignLeft
                }
                RowLayout {
                    Layout.fillWidth: true
                    visible: root.progress >= 0
                    spacing: Theme.spacing.small
                    StyledRect {
                        Layout.fillWidth: true
                        implicitHeight: 6
                        radius: 3
                        color: Theme.colors.m3surfaceContainerHighest
                        StyledRect {
                            width: parent.width * Math.max(0, root.progress) / 100
                            height: parent.height
                            radius: 3
                            color: Theme.colors.m3primary
                        }
                    }
                    StyledText { text: root.progress + "%"; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            visible: actionsRepeater.count > 0 || root.otp !== ""
            spacing: Theme.spacing.small

            StyledRect {
                visible: root.otp !== ""
                Layout.fillWidth: true
                implicitHeight: otpRow.implicitHeight + Theme.padding.normal * 2
                radius: Theme.rounding.full
                color: Theme.tint(Theme.colors.m3primaryContainer)

                RowLayout {
                    id: otpRow
                    anchors.centerIn: parent
                    spacing: Theme.spacing.small
                    MaterialIcon { icon: root.otpCopied ? "check" : "content_copy"; color: Theme.colors.m3onPrimaryContainer }
                    StyledText {
                        text: (root.otpCopied ? I18n.tr("Đã chép mã ") : I18n.tr("Chép mã ")) + root.otp
                        color: Theme.colors.m3onPrimaryContainer
                        font.weight: Font.DemiBold
                    }
                }
                StateLayer {
                    onActivated: { Clipboard.copySecret(root.otp); root.otpCopied = true; }
                }
            }

            Repeater {
                id: actionsRepeater

                model: Nf.buttonActions(root.modelData.actions)

                StyledRect {
                    required property var modelData
                    required property int index
                    Layout.fillWidth: true
                    implicitHeight: actionText.implicitHeight + Theme.padding.normal * 2
                    radius: Theme.rounding.full
                    color: Theme.tint(Theme.colors.m3secondaryContainer)

                    StyledText {
                        id: actionText
                        anchors.centerIn: parent
                        text: (Notifs.latestToast?.id === root.modelData.id ? (parent.index + 1) + " · " : "") + parent.modelData.text
                        color: Theme.colors.m3onSecondaryContainer
                    }
                    StateLayer {
                        onActivated: parent.modelData.invoke()
                    }
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            visible: root.modelData.hasInlineReply
            spacing: Theme.spacing.small

            StyledRect {
                Layout.fillWidth: true
                implicitHeight: 36
                radius: Theme.rounding.full
                color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
                border.width: reply.activeFocus ? 2 : 0
                border.color: Theme.colors.m3primary

                TextInput {
                    id: reply
                    Keys.onPressed: e => EmacsKeys.handle(reply, e, [], false)
                    anchors.fill: parent
                    anchors.leftMargin: Theme.padding.large
                    anchors.rightMargin: Theme.padding.large
                    verticalAlignment: TextInput.AlignVCenter
                    color: Theme.colors.m3onSurface
                    selectionColor: Theme.colors.m3primary
                    font.family: Theme.fontFamily
                    font.pixelSize: Theme.fontSize.normal
                    clip: true
                    onAccepted: root.sendReply()
                    Keys.onEscapePressed: { text = ""; focus = false; }
                }
                StyledText {
                    anchors.fill: parent
                    anchors.leftMargin: Theme.padding.large
                    verticalAlignment: Text.AlignVCenter
                    visible: reply.text === "" && !reply.activeFocus
                    text: root.modelData.inlineReplyPlaceholder || I18n.tr("Trả lời…")
                    color: Theme.colors.m3outline
                    elide: Text.ElideRight
                }
            }
            IconButton {
                icon: "send"
                disabled: reply.text.trim() === ""
                onClicked: root.sendReply()
            }
        }
    }
}
