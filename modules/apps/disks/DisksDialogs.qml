import QtQuick
import qs.theme
import qs.services
import qs.components
import "../pdf"
import "../../../lib/disks.js" as D
import "../../../lib/sysinfo.js" as Sys

PdfCard {
    id: root

    required property var helper
    property string mode: ""
    property var block: null
    property var drive: null
    property var view: null
    property var blocks: ({})
    property var form: ({})
    property var can: null
    property var smart: null
    readonly property var wanted: open && mode !== "smart" ? D.plan(mode, block, form, view) : null
    readonly property bool makes: mode === "createPart" && form.kind !== "extended" || mode === "formatPart"
    readonly property bool typed: D.TYPED.indexOf(mode) >= 0

    function show(m: string, b: var, v: var, more: var): void {
        const erase = m === "editPart";
        block = b; view = v; drive = v ? v.drive : null; can = null; smart = null;
        form = Object.assign({ scheme: "gpt", fsType: "ext4", samples: 40, sampleSize: 4 * D.MIB, by: D.nameNow(b), label: (erase || m === "label") && b ? b.idLabel || "" : "", name: b ? b.partName || "" : "", partType: b ? b.partType || "" : "", boot: D.bootable(b), size: "", erase: "", kind: "", luks: false, pass: "", again: "", old: "", typed: "",
            file: "", on: true, dir: "", options: D.MOUNT_OPTIONS, standby: drive ? drive.standby : -1, apm: drive ? drive.apm : -1, aam: drive ? drive.aam : -1 }, more || {});
        mode = m;
        open = true;
        Qt.callLater(aim);
        if (makes) look(form.fsType);
        if (m === "smart") helper.send(D.request(helper.nextId++, "smartDetail", null, { drivePath: drive.path }));
    }
    function put(key: string, value: var): void { if (form[key] !== value) form = Object.assign({}, form, { [key]: value }); }
    function look(fs: string): void {
        can = null;
        put("fsType", fs);
        if (fs) helper.send(D.request(helper.nextId++, "canFormat", null, { fsType: fs }));
    }
    function enter(): void { if (ready && !typed) accepted(); }
    function aim(): void {
        const first = fields.find(f => f.visible);
        if (open && first) first.take();
    }
    function quit(): void { open = false; form = ({}); mode = ""; }

    readonly property list<LabeledField> fields: [sizeField, labelField, nameField, oldField, passField, againField, dirField, optionsField, typedField]

    title: I18n.tr(D.TITLES[mode] || "")
    accept: mode === "smart" ? I18n.tr("Đóng") : typed && mode !== "benchWrite" && mode !== "ownAll" ? I18n.tr("Xoá và tiếp tục") : I18n.tr("Thực hiện")
    instant: mode === "smart"
    ready: mode === "smart" || wanted !== null && !(makes && can && !can.available)
    onClosed: quit()
    onAccepted: {
        const w = wanted;
        if (w) helper.ask(w.op, mode === "power" || mode === "newImage" ? null : block, Object.assign(mode === "power" ? { drivePath: drive.path } : {}, w));
        quit();
    }

    StyledText {
        width: parent.width
        visible: root.block !== null && root.mode !== "newImage"
        wrapMode: Text.Wrap
        font.weight: Font.Medium
        text: root.block ? D.diskTitle(root.view) + "  ·  " + D.shortName(root.block) + "  ·  " + Sys.formatBytes(root.mode === "createPart" ? root.form.room ?? 0 : root.block.size) + (root.block.idLabel ? "  ·  " + root.block.idLabel : "") : ""
    }
    ChoiceRow { visible: root.mode === "formatDisk"; choices: D.SCHEMES; value: root.form.scheme; onPicked: id => root.put("scheme", id) }
    ChoiceRow {
        visible: root.mode === "createPart" && !!root.block && root.block.tableType === "dos" && root.form.kind !== "logical"
        choices: D.KINDS
        value: root.form.kind
        onPicked: id => root.put("kind", id)
    }
    LabeledField {
        id: sizeField
        onSent: root.enter()
        visible: root.mode === "createPart" || root.mode === "resizePart" || root.mode === "newImage"
        title: root.mode === "resizePart" && root.block ? I18n.tr("Cỡ (MiB), nhiều nhất %1").arg(Math.floor(D.roomAfter(root.view, root.block) / D.MIB)) : I18n.tr("Cỡ (MiB)")
        value: root.form.size ?? ""
        onEdited: t => root.put("size", t)
    }
    StyledText {
        width: parent.width
        visible: root.mode === "resizePart" && !!root.block && !root.block.hasFilesystem && !!root.block.idType
        wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Phân vùng này chỉ nới rộng được, không thu nhỏ được.")
    }
    ChoiceRow { visible: root.makes; choices: root.mode === "createPart" ? D.FS_TYPES : D.FS_TYPES.filter(x => x.id); value: root.form.fsType; onPicked: id => root.look(id) }
    StyledText {
        width: parent.width
        visible: root.makes && !!root.can && !root.can.available
        wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
        text: root.can ? I18n.tr("Cần cài gói %1 để định dạng kiểu này").arg(root.can.package || root.can.missing || "") : ""
    }
    LabeledField { id: labelField; onSent: root.enter(); visible: root.makes && root.form.fsType !== "" || root.mode === "label" || root.mode === "editPart" && !!root.block && root.block.hasFilesystem; title: I18n.tr("Nhãn"); value: root.form.label ?? ""; onEdited: t => root.put("label", t) }
    LabeledField { id: nameField; onSent: root.enter(); visible: root.mode === "editPart" && !!root.block && D.partTypes(root.block, root.blocks) === D.GPT_TYPES; title: I18n.tr("Tên phân vùng"); value: root.form.name ?? ""; onEdited: t => root.put("name", t) }
    ChoiceRow { visible: root.mode === "editPart"; title: I18n.tr("Loại phân vùng"); choices: D.partTypes(root.block, root.blocks); value: root.form.partType; onPicked: id => root.put("partType", id) }
    Chip { visible: root.mode === "editPart"; text: I18n.tr("Khởi động được từ phân vùng này"); selected: !!root.form.boot; onClicked: root.put("boot", !root.form.boot) }
    Chip { visible: root.makes && root.form.fsType !== "" && root.form.fsType !== "swap"; icon: "lock"; text: I18n.tr("Mã hoá bằng mật khẩu"); selected: !!root.form.luks; onClicked: root.put("luks", !root.form.luks) }
    LabeledField { id: oldField; onSent: root.enter(); visible: root.mode === "changePass"; title: I18n.tr("Mật khẩu hiện tại"); hides: true; value: root.form.old ?? ""; onEdited: t => root.put("old", t) }
    LabeledField {
        id: passField
        onSent: root.enter()
        visible: root.makes && !!root.form.luks || root.mode === "unlock" || root.mode === "changePass" || root.mode === "crypttab" && !!root.form.on
        title: root.mode === "changePass" ? I18n.tr("Mật khẩu mới") : root.mode === "crypttab" ? I18n.tr("Mật khẩu để tự mở (để trống thì hỏi lúc khởi động)") : I18n.tr("Mật khẩu của ổ")
        hides: true; value: root.form.pass ?? ""; onEdited: t => root.put("pass", t)
    }
    LabeledField {
        id: againField
        onSent: root.enter()
        visible: root.makes && !!root.form.luks || root.mode === "changePass"
        title: I18n.tr("Gõ lại mật khẩu. Quên mật khẩu là mất dữ liệu.")
        hides: true; bad: !!root.form.again && root.form.again !== root.form.pass; value: root.form.again ?? ""; onEdited: t => root.put("again", t)
    }
    ChoiceRow {
        visible: root.mode === "formatDisk" || root.makes
        title: I18n.tr("Xoá dữ liệu cũ")
        choices: D.erases(root.mode, root.drive)
        value: root.form.erase
        onPicked: id => root.put("erase", id)
    }
    Row {
        visible: root.mode === "restore" || root.mode === "newImage"
        width: parent.width
        spacing: Theme.spacing.small
        Chip {
            id: chooser
            icon: "folder_open"
            text: root.mode === "restore" ? I18n.tr("Chọn ảnh đĩa") : I18n.tr("Chọn nơi lưu")
            onClicked: root.mode === "restore" ? FilePicker.pick({ title: I18n.tr("Chọn ảnh đĩa"), filters: [I18n.tr("Ảnh đĩa") + " | *.img *.iso *.raw *.xz *.gz *.zst *.bz2"] }, p => { if (p) root.put("file", p); })
                                               : FilePicker.pick({ title: I18n.tr("Tạo ảnh đĩa mới"), save: true, start: "~/disk.img" }, p => { if (p) root.put("file", p); })
        }
        StyledText { width: parent.width - chooser.width - parent.spacing; anchors.verticalCenter: parent.verticalCenter; elide: Text.ElideMiddle; text: root.form.file || I18n.tr("Chưa chọn tệp") }
    }
    Chip { visible: root.mode === "fstab" || root.mode === "crypttab"; text: root.mode === "fstab" ? I18n.tr("Tự gắn mỗi lần khởi động") : I18n.tr("Tự mở khoá mỗi lần khởi động"); selected: !!root.form.on; onClicked: root.put("on", !root.form.on) }
    ChoiceRow { visible: root.mode === "fstab" && !!root.form.on; title: I18n.tr("Nhận ra ổ theo"); choices: D.nameChoices(root.block); value: root.form.by; onPicked: id => root.put("by", id) }
    ChoiceRow { visible: root.mode === "bench" || root.mode === "benchWrite"; title: I18n.tr("Số lần đo"); choices: D.SAMPLES; value: root.form.samples; onPicked: id => root.put("samples", id) }
    ChoiceRow { visible: root.mode === "bench" || root.mode === "benchWrite"; title: I18n.tr("Cỡ mỗi lần đo"); choices: D.SAMPLE_SIZES; value: root.form.sampleSize; onPicked: id => root.put("sampleSize", id) }
    LabeledField { id: dirField; onSent: root.enter(); visible: root.mode === "fstab" && !!root.form.on; title: I18n.tr("Thư mục gắn"); value: root.form.dir ?? ""; onEdited: t => root.put("dir", t.trim()) }
    LabeledField { id: optionsField; onSent: root.enter(); visible: root.mode === "fstab" && !!root.form.on; title: I18n.tr("Tuỳ chọn gắn"); value: root.form.options ?? ""; onEdited: t => root.put("options", t.trim()) }
    StyledText { visible: root.mode === "power" && !!root.drive && root.drive.protected; width: parent.width; wrapMode: Text.Wrap; color: Theme.colors.m3onErrorContainer; text: I18n.tr(D.SYSTEM_DRIVE_NOTE) }
    ChoiceRow { visible: root.mode === "power" && !!root.drive && root.drive.pmSupported; title: I18n.tr("Ngủ khi không dùng"); choices: D.STANDBY; value: root.form.standby; onPicked: id => root.put("standby", id) }
    ChoiceRow { visible: root.mode === "power" && !!root.drive && root.drive.apmSupported; title: I18n.tr("Mức điện năng"); choices: D.APM; value: root.form.apm; onPicked: id => root.put("apm", id) }
    ChoiceRow { visible: root.mode === "power" && !!root.drive && root.drive.aamSupported; title: I18n.tr("Độ ồn"); choices: D.AAM; value: root.form.aam; onPicked: id => root.put("aam", id) }

    Column {
        visible: root.mode === "smart"
        width: parent.width
        spacing: Theme.spacing.small
        StyledText {
            width: parent.width; wrapMode: Text.Wrap
            color: root.smart && root.smart.failing ? Theme.colors.m3error : Theme.colors.m3onSurface
            text: !root.smart ? I18n.tr("Đang đọc…") : [I18n.tr(D.healthText(root.smart)), root.smart.tempC ? root.smart.tempC + " °C" : "", root.smart.powerOnHours ? I18n.tr("Đã chạy %1 giờ").arg(root.smart.powerOnHours) : "",
                root.smart.badSectors > 0 ? I18n.tr("%1 cung hỏng").arg(root.smart.badSectors) : "", root.smart.selftestStatus === "inprogress" ? I18n.tr("Đang tự kiểm, còn %1%").arg(root.smart.selftestPercent) : ""].filter(x => x).join("  ·  ")
        }
        Flow {
            width: parent.width
            spacing: 6
            Repeater {
                model: D.healthActions(root.smart)
                Chip { required property var modelData; text: modelData.label; onClicked: root.helper.ask("smartTest", null, { drivePath: root.drive.path, kind: modelData.id }) }
            }
        }
        Repeater {
            model: root.smart && root.smart.attributes || []
            Item {
                required property var modelData
                width: parent.width
                height: 24
                StyledText { anchors { left: parent.left; right: value.left; verticalCenter: parent.verticalCenter } elide: Text.ElideRight; size: "small"; text: I18n.tr(D.attrName(parent.modelData.name)) }
                StyledText { id: value; anchors { right: parent.right; verticalCenter: parent.verticalCenter } size: "small"; color: parent.modelData.failing ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant; text: D.attrValue(parent.modelData, Sys.formatBytes) }
            }
        }
    }

    LabeledField {
        id: typedField
        onSent: root.enter()
        visible: root.typed
        title: I18n.tr(D.WARNINGS[root.mode] || "") + " " + I18n.tr("Gõ %1 để xác nhận.").arg(D.shortName(root.block))
        hint: D.shortName(root.block)
        bad: value !== "" && !D.confirmMatches(value, root.block)
        value: root.form.typed ?? ""
        onEdited: t => root.put("typed", t)
    }
}
