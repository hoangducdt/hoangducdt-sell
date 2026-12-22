import QtQuick
import qs.services
import qs.components

SettingRow {
    id: root
    property string file
    visible: NiriCfg.absent(file)
    icon: "note_add"; title: I18n.tr("Chưa có tệp cấu hình cho phần này")
    description: NiriConf.createError !== "" ? NiriConf.createError
        : I18n.tr("Phần này ghi vào ~/.config/niri/%1. Tạo tệp thì shell thêm một dòng include vào config.kdl (có sao lưu, niri kiểm tra trước)").arg(NiriCfg.files[file] ?? "")
    Chip { text: I18n.tr("Tạo tệp"); icon: "add"; selected: true; onClicked: NiriConf.createCfg(root.file) }
}
