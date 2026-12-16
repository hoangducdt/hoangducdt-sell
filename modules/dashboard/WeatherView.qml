import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/weather.js" as Wx

ColumnLayout {
    id: root

    property bool compact: false
    property bool active: true
    Hold { service: Weather; want: root.visible && root.active }
    spacing: Theme.spacing.normal

    StyledText {
        visible: !Weather.city
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        text: I18n.tr("Đặt thành phố trong Cài đặt → Chung → Thời tiết")
        color: Theme.colors.m3onSurfaceVariant
    }
    StyledText { visible: Weather.error !== ""; text: Weather.error; color: Theme.colors.m3error }

    // 6.75.2: warnings for today / tomorrow, worked out from the forecast
    Flow {
        visible: Weather.alerts.length > 0
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: Weather.alerts
            StyledRect {
                id: al
                required property var modelData
                implicitWidth: alRow.implicitWidth + Theme.padding.large * 2
                implicitHeight: 36
                radius: height / 2
                color: Qt.alpha(modelData.level === 2 ? Theme.colors.m3error : Theme.colors.m3tertiary, 0.18)
                RowLayout {
                    id: alRow
                    anchors.centerIn: parent
                    spacing: 6
                    MaterialIcon { icon: al.modelData.icon; fill: 1; color: al.modelData.level === 2 ? Theme.colors.m3error : Theme.colors.m3tertiary }
                    StyledText { text: I18n.tr(al.modelData.label) + " · " + (al.modelData.day === 0 ? I18n.tr("hôm nay") : I18n.tr("ngày mai")); font.weight: Font.DemiBold }
                }
            }
        }
        StyledText { height: 36; text: I18n.tr("theo dự báo thời tiết"); size: "small"; color: Theme.colors.m3outline }
    }

    RowLayout {
        visible: !!Weather.forecast
        spacing: Theme.spacing.large
        MaterialIcon { icon: Weather.forecast?.icon ?? "cloud"; fill: 1; font.pixelSize: root.compact ? 44 : 64; color: Theme.colors.m3primary }
        ColumnLayout {
            spacing: 0
            StyledText { text: (Weather.forecast?.temp ?? "–") + Weather.unitLabel; size: "extraLarge"; font.weight: Font.Bold }
            StyledText { text: I18n.tr(Weather.forecast?.label ?? ""); color: Theme.colors.m3onSurfaceVariant }
            StyledText { text: Weather.place; size: "small"; color: Theme.colors.m3outline }
        }
        ColumnLayout {
            visible: !root.compact
            spacing: 2
            StyledText { text: I18n.tr("Độ ẩm ") + (Weather.forecast?.humidity ?? "–") + "%"; size: "small" }
            StyledText { text: I18n.tr("Gió ") + Math.round(Weather.forecast?.wind ?? 0) + " km/h"; size: "small" }
            // 6.75.1: UV now (with its band) · today's sunrise / sunset
            StyledText {
                readonly property var lv: Wx.uvLevel(Weather.forecast?.uv ?? null)
                visible: !!lv
                text: "UV " + (Weather.forecast?.uv ?? "") + " · " + I18n.tr(lv?.label ?? "")
                size: "small"
                color: (lv?.index ?? 0) >= 3 ? Theme.colors.m3error : Theme.colors.m3onSurface
            }
            StyledText {
                readonly property var d0: Weather.forecast?.days?.[0] ?? null
                visible: !!d0?.sunrise
                text: "↑ " + (d0?.sunrise ?? "") + "  ↓ " + (d0?.sunset ?? "")
                size: "small"
                color: Theme.colors.m3onSurfaceVariant
            }
        }
    }

    RowLayout {
        visible: !root.compact && !!Weather.forecast
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: Weather.forecast?.days ?? []
            StyledRect {
                id: day
                required property var modelData
                required property int index
                readonly property var uvl: Wx.uvLevel(modelData.uv)
                Layout.fillWidth: true
                implicitHeight: 132
                radius: Theme.rounding.large
                color: index === 0 ? Qt.alpha(Theme.colors.m3primary, 0.14) : Theme.tint(Theme.colors.m3surfaceContainerHigh)
                ColumnLayout {
                    anchors.centerIn: parent
                    spacing: 2
                    // 6.75.1: the weekday in the shell's language (was fixed Vietnamese)
                    StyledText { Layout.alignment: Qt.AlignHCenter; text: day.index === 0 ? I18n.tr("Hôm nay") : Theme.fmtDate(new Date(day.modelData.date + "T12:00"), "ddd"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                    MaterialIcon { Layout.alignment: Qt.AlignHCenter; icon: day.modelData.icon; fill: 1; color: Theme.colors.m3primary }
                    StyledText { Layout.alignment: Qt.AlignHCenter; text: day.modelData.max + "° / " + day.modelData.min + "°"; size: "small" }
                    StyledText {
                        Layout.alignment: Qt.AlignHCenter
                        visible: day.modelData.rain != null
                        text: "☂ " + day.modelData.rain + "%" + (day.modelData.rainSum ? " · " + day.modelData.rainSum + " mm" : "")
                        size: "small"
                        color: Theme.colors.m3onSurfaceVariant
                    }
                    StyledText {
                        Layout.alignment: Qt.AlignHCenter
                        visible: !!day.uvl
                        text: "UV " + Math.round(day.modelData.uv ?? 0)
                        size: "small"
                        font.weight: (day.uvl?.index ?? 0) >= 3 ? Font.Bold : Font.Normal
                        color: (day.uvl?.index ?? 0) >= 3 ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
                    }
                }
            }
        }
    }

    // 6.75.3: more cities (weather.cities), a card each
    Flow {
        visible: !root.compact && Weather.cities.length > 0
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: Weather.cities
            StyledRect {
                id: oc
                required property string modelData
                readonly property var w: Weather.others[modelData] ?? null
                implicitWidth: 220
                implicitHeight: 64
                radius: Theme.rounding.large
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                RowLayout {
                    anchors.fill: parent
                    anchors.margins: Theme.padding.normal
                    spacing: Theme.spacing.normal
                    MaterialIcon { icon: oc.w?.icon ?? (oc.w?.error ? "cloud_off" : "cloud"); fill: 1; font.pixelSize: 32; color: Theme.colors.m3primary }
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 0
                        StyledText { Layout.fillWidth: true; text: oc.w?.place || oc.modelData; font.weight: Font.Bold }
                        StyledText {
                            Layout.fillWidth: true
                            text: oc.w?.error ? I18n.tr("Không tìm thấy") : oc.w ? I18n.tr(oc.w.label) + (oc.w.max != null ? " · " + oc.w.max + "° / " + oc.w.min + "°" : "") : "…"
                            size: "small"
                            color: Theme.colors.m3onSurfaceVariant
                        }
                    }
                    StyledText { visible: oc.w?.temp != null; text: (oc.w?.temp ?? "") + "°"; font.pixelSize: Theme.fpx(26); font.weight: Font.Light }
                }
            }
        }
    }
}
