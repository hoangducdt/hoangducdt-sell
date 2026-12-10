import QtQuick
import Quickshell.Widgets
import qs.theme
import qs.services

// Spinning "vinyl" cover with an equaliser ring around it (the audio's bands radiating out).
Item {
    id: root
    property var player: Media.active
    property bool active: true            // spin / listen only while the host is shown
    property real discSize: 132
    readonly property real ring: Math.round(discSize * 0.22)   // room for the ring around

    implicitWidth: discSize + ring * 2
    implicitHeight: implicitWidth

    Visualiser {
        anchors.fill: parent
        style: "ring"
        ringInner: root.discSize / root.implicitWidth + 0.02
        bands: 48
        peak: true
        gap: 0.35
        active: root.active && !Theme.calm
    }
    ClippingRectangle {
        id: disc
        anchors.centerIn: parent
        width: root.discSize
        height: width
        radius: width / 2
        color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
        Image {
            anchors.fill: parent
            source: root.player?.trackArtUrl ?? ""
            // album art is decoded at most 512 px (a cover can be 3000 px; shown ~300)
            sourceSize: Qt.size(512, 512)
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
            visible: status === Image.Ready
        }
        MaterialIcon {
            anchors.centerIn: parent
            visible: !(root.player?.trackArtUrl)
            icon: "music_note"
            font.pixelSize: root.discSize * 0.36
            color: Theme.colors.m3onSurfaceVariant
        }
        RotationAnimator on rotation {
            id: spin
            // Resume from the current angle (no jump back to 0 after a pause).
            from: disc.rotation; to: disc.rotation + 360; duration: spin.spinPeriod
            readonly property int spinPeriod: 12000
            loops: Animation.Infinite
            running: root.active && (root.player?.isPlaying ?? false) && !Theme.calm
        }
    }
    // Centre hole + groove ring
    Rectangle { anchors.centerIn: parent; width: root.discSize * 0.23; height: width; radius: width / 2; color: Theme.colors.m3surfaceContainer; border.width: 4; border.color: Qt.alpha(Theme.colors.m3onSurface, 0.25) }
    Rectangle { anchors.centerIn: parent; width: root.discSize; height: width; radius: width / 2; color: "transparent"; border.width: 2; border.color: Qt.alpha(Theme.colors.m3primary, 0.4) }
}
