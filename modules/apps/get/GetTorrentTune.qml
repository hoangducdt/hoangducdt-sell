import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../pdf"
import "../files"
import "../../../lib/downloads.js" as D
import "../../../lib/sysinfo.js" as Sys

PdfCard {
    id: root

    property var settings: ({})
    signal changed(var o)

    title: I18n.tr("Cài đặt torrent")
    instant: true
    accept: I18n.tr("Xong")
    onAccepted: closed()
    onOpenChanged: if (open) own.text = (settings.trackers ?? []).join(" ")

    Flickable {
        width: parent.width
        height: Math.min(contentHeight, root.height - 220)
        contentHeight: body.implicitHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        Column {
            id: body
            width: parent.width
            spacing: Theme.spacing.normal
            GetChoice {
                title: I18n.tr("Ngừng chia sẻ khi đã gửi đi")
                choices: D.SEED_RATIOS; value: root.settings.seedRatio ?? 0
                nameOf: v => v ? I18n.tr("%1% dung lượng").arg(v) : I18n.tr("Không giới hạn")
                onChosen: v => root.changed({ seedRatio: v })
            }
            GetChoice {
                title: I18n.tr("Ngừng chia sẻ sau")
                choices: D.SEED_MINUTES; value: root.settings.seedMinutes ?? 0
                nameOf: v => !v ? I18n.tr("Không giới hạn") : v < 60 ? I18n.tr("%1 phút").arg(v) : I18n.tr("%1 giờ").arg(v / 60)
                onChosen: v => root.changed({ seedMinutes: v })
            }
            GetChoice {
                title: I18n.tr("Giới hạn tốc độ gửi đi")
                choices: D.UP_LIMITS; value: root.settings.up ?? 0
                nameOf: v => v ? Sys.formatBytes(v) + "/s" : I18n.tr("Không giới hạn")
                onChosen: v => root.changed({ up: v })
            }
            GetChoice {
                title: I18n.tr("Mã hoá kết nối")
                choices: D.ENCRYPTION; value: root.settings.encryption ?? "allow"
                nameOf: v => ({ allow: I18n.tr("Khi bên kia hỗ trợ"), force: I18n.tr("Luôn mã hoá"), off: I18n.tr("Không mã hoá") })[v]
                onChosen: v => root.changed({ encryption: v })
            }
            GetChoice {
                title: I18n.tr("Số kết nối tối đa")
                choices: [100, 200, 500, 1000]; value: root.settings.connections ?? 500
                onChosen: v => root.changed({ connections: v })
            }
            GetChoice {
                title: I18n.tr("Cổng nhận kết nối")
                choices: [0, 6881, 51413]; value: root.settings.port ?? 0
                nameOf: v => v ? String(v) : I18n.tr("Tự chọn")
                onChosen: v => root.changed({ port: v })
            }
            GetChoice {
                title: I18n.tr("Chờ thông tin của magnet tối đa")
                choices: [30, 60, 120, 300]; value: root.settings.metaTimeout ?? 60
                nameOf: v => v < 60 ? I18n.tr("%1 giây").arg(v) : I18n.tr("%1 phút").arg(v / 60)
                onChosen: v => root.changed({ metaTimeout: v })
            }
            Repeater {
                model: [["noDHT", I18n.tr("Tìm người chia sẻ qua DHT"), true], ["noLSD", I18n.tr("Tìm người chia sẻ trong mạng nội bộ"), true],
                        ["noUTP", I18n.tr("Dùng uTP (đỡ nghẽn mạng)"), true],
                        ["noUPnP", I18n.tr("Tự mở cổng trên router (UPnP, NAT-PMP)"), true], ["noWebTrackers", I18n.tr("Thêm tracker công khai lấy từ mạng, mỗi ngày một lần"), true],
                        ["keepTorrent", I18n.tr("Lưu tệp .torrent của magnet cạnh tệp tải về"), false], ["allocate", I18n.tr("Giữ trước chỗ trên ổ cho cả torrent"), false]]
                RowLayout {
                    required property var modelData
                    width: body.width
                    spacing: Theme.spacing.normal
                    StyledText { Layout.fillWidth: true; text: modelData[1]; wrapMode: Text.Wrap }
                    StyledSwitch {
                        real: modelData[2] ? root.settings[modelData[0]] !== true : root.settings[modelData[0]] === true
                        onToggled: { const o = {}; o[modelData[0]] = modelData[2] ? !checked : checked; root.changed(o); }
                    }
                }
            }
            StyledText { text: I18n.tr("Tracker thêm cho mọi torrent (cách nhau bằng dấu cách)"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
            DialogField {
                id: own
                width: parent.width
                hint: "udp://tracker.example:1337/announce"
                onAccepted: root.changed({ trackers: D.trackerLines(text) })
                onEscaped: root.closed()
                input.onEditingFinished: root.changed({ trackers: D.trackerLines(text) })
            }
            StyledText {
                width: parent.width; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Torrent riêng tư chỉ dùng tracker của chính nó.")
            }
        }
    }
}
