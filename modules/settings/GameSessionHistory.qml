import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/gamesession.js" as S

// 6.148: the play sessions kept per game (services/GameSessions.qml) — the last one's numbers, the
// time played over the sessions kept, and the AVG FPS of each as a small bar chart.
ColumnLayout {
    id: root
    spacing: Theme.spacing.small

    readonly property var games: Object.keys(GameSessions.history)
        .sort((a, b) => (GameSessions.history[b][0]?.start ?? 0) - (GameSessions.history[a][0]?.start ?? 0))

    StyledText {
        visible: root.games.length === 0
        text: I18n.tr("Chưa có phiên chơi nào được ghi")
        color: Theme.colors.m3onSurfaceVariant
    }
    Repeater {
        model: root.games
        StyledRect {
            id: card
            required property string modelData
            readonly property var list: GameSessions.history[modelData] ?? []
            readonly property var last: list[0] ?? null
            readonly property real maxAvg: Math.max(1, ...list.map(e => e.avg ?? 0))
            Layout.fillWidth: true
            implicitHeight: col.implicitHeight + Theme.padding.normal * 2
            radius: Theme.rounding.normal
            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            ColumnLayout {
                id: col
                anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.normal }
                spacing: 4
                RowLayout {
                    Layout.fillWidth: true
                    StyledText { text: card.modelData; font.weight: Font.DemiBold }
                    StyledText {
                        Layout.fillWidth: true; size: "small"; color: Theme.colors.m3onSurfaceVariant
                        text: I18n.tr("%1 phiên · tổng %2").arg(card.list.length).arg(S.duration(card.list.reduce((t, e) => t + (e.durMs ?? 0), 0), s => I18n.tr(s)))
                    }
                    // the AVG FPS of each session kept, oldest left
                    Row {
                        spacing: 2
                        Repeater {
                            model: card.list.slice().reverse()
                            Rectangle {
                                required property var modelData
                                width: 5; height: 4 + 20 * (modelData.avg ?? 0) / card.maxAvg
                                anchors.bottom: parent.bottom
                                radius: 1; color: Theme.colors.m3primary
                            }
                        }
                    }
                    IconButton { icon: "delete"; tooltip: I18n.tr("Xoá lịch sử của game này"); onClicked: GameSessions.forget(card.modelData) }
                }
                StyledText {
                    Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                    text: card.last ? Qt.formatDateTime(new Date(card.last.start), "dd/MM HH:mm") + " · " + S.duration(card.last.durMs, s => I18n.tr(s))
                                      + " · " + S.text(Object.assign({ exe: card.modelData }, card.last), s => I18n.tr(s)).body : ""
                }
            }
        }
    }
}
