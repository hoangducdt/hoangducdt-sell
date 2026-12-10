import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../lib/schema.js" as S

// Claude Code ~/.claude/settings.json, generated from the official schema (schemastore):
// permission rules first, then every option (search, set / reset to default).
ColumnLayout {
    id: root
    spacing: Theme.spacing.small
    Layout.fillWidth: true

    readonly property var obj: { try { return JSON.parse(AppCfg.text("claude") || "{}"); } catch (e) { return {}; } }
    readonly property string bundled: Quickshell.shellDir + "/assets/schemas/claude-code-settings.json"
    readonly property string cached: Paths.cacheDir + "/claude-code-settings.schema.json"
    property string part: "all"
    property var schema: ({})
    readonly property var allFields: S.fields(schema)
    readonly property var perms: allFields.find(f => f.key === "permissions") ?? null
    property string query: ""
    property bool onlySet: false
    property var openObjs: ({})

    function update(path: var, value: var): void {
        AppCfg.edit("claude", t => {
            let o;
            try { o = JSON.parse(t || "{}"); } catch (e) { return t; }
            let p = o;
            for (let i = 0; i < path.length - 1; i++) {
                if (typeof p[path[i]] !== "object" || p[path[i]] === null) p[path[i]] = {};
                p = p[path[i]];
            }
            const last = path[path.length - 1];
            if (value === undefined) delete p[last]; else p[last] = value;
            // drop objects left empty by a reset
            if (value === undefined && path.length > 1 && Object.keys(p).length === 0) {
                let q = o; for (let i = 0; i < path.length - 2; i++) q = q[path[i]];
                delete q[path[path.length - 2]];
            }
            return JSON.stringify(o, null, 2) + "\n";
        });
    }
    function valueAt(path: var): var { let v = obj; for (const k of path) { if (v == null || typeof v !== "object") return undefined; v = v[k]; } return v; }

    // schema: cached copy (refreshed weekly) or the one bundled with the shell
    // the cached download is used only when it really is the settings schema
    FileView { id: cacheFile; path: root.cached; printErrors: false
        onLoaded: { let d = null; try { d = JSON.parse(text()); } catch (e) {} if (S.isSchema(d)) root.schema = d; else bundledFile.reload(); }
        onLoadFailed: bundledFile.reload() }
    FileView { id: bundledFile; path: root.bundled; printErrors: false
        onLoaded: if (!root.allFields.length) { try { root.schema = JSON.parse(text()); } catch (e) {} } }
    Process {
        running: true
        command: ["sh", "-c", '[ -n "$(find "$1" -mtime -7 2>/dev/null)" ] && exit 0; mkdir -p "$(dirname "$1")"; curl -fsSL --max-time 20 https://json.schemastore.org/claude-code-settings.json -o "$1.part" && mv "$1.part" "$1"', "sh", root.cached]
        onExited: cacheFile.reload()
    }

    // the permission fields in plain words (the schema's own text is English and technical)
    readonly property var permWords: ({
        allow: { t: I18n.tr("Tự cho phép"), d: I18n.tr("Việc Claude được làm mà không hỏi bạn"), i: "check_circle" },
        ask: { t: I18n.tr("Luôn hỏi"), d: I18n.tr("Việc Claude phải hỏi bạn mỗi lần"), i: "help" },
        deny: { t: I18n.tr("Chặn"), d: I18n.tr("Việc Claude không bao giờ được làm"), i: "block" },
        defaultMode: { t: I18n.tr("Chế độ khi mở"), d: I18n.tr("Claude hỏi bạn tới mức nào khi bắt đầu một phiên"), i: "tune" },
        additionalDirectories: { t: I18n.tr("Thư mục thêm"), d: I18n.tr("Thư mục ngoài dự án mà Claude được đọc/sửa"), i: "create_new_folder" },
        disableBypassPermissionsMode: { t: I18n.tr("Cấm chế độ bỏ qua mọi hỏi"), d: I18n.tr("Không cho bật chế độ chạy mọi thứ mà không hỏi"), i: "gpp_good" },
        disableAutoMode: { t: I18n.tr("Cấm chế độ tự động"), d: I18n.tr("Không cho bật chế độ Claude tự quyết khi nào cần hỏi"), i: "gpp_good" },
        blockWritesOutsideWorkingDirectories: { t: I18n.tr("Chỉ sửa trong dự án"), d: I18n.tr("Claude không được ghi file ngoài thư mục đang làm việc"), i: "folder_managed" }
    })
    readonly property var modeWords: ({
        default: I18n.tr("Hỏi khi cần"), acceptEdits: I18n.tr("Tự nhận sửa file"), plan: I18n.tr("Chỉ lập kế hoạch"),
        auto: I18n.tr("Tự động"), dontAsk: I18n.tr("Không hỏi (chặn việc chưa cho phép)"),
        bypassPermissions: I18n.tr("Bỏ qua mọi hỏi (nguy hiểm)"), delegate: I18n.tr("Uỷ quyền"), manual: I18n.tr("Thủ công"), disable: I18n.tr("Cấm")
    })

    // part: "perms" = the permission rules only, "options" = every other option, "all" = both
    ColumnLayout {
        visible: root.part !== "options"
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        // ── Permission rules ──
        StyledText { text: I18n.tr("Quyền của Claude"); font.weight: Font.Bold; color: Theme.colors.m3primary }
        StyledText {
            Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
            text: I18n.tr("Mỗi luật là Công cụ(mẫu), vd Bash(npm run test:*), Read(./.env), WebFetch(domain:github.com), Edit(src/**).")
        }
        Repeater {
            model: root.perms ? root.perms.children : []
            SchemaField {
                required property var modelData
                field: modelData
                value: root.valueAt(["permissions", modelData.key])
                readonly property var known: root.permWords[modelData.key] ?? null
                title: known ? known.t : ""
                desc: known ? known.d : ""
                icon: known?.i ?? ""
                iconColor: modelData.key === "deny" ? Theme.colors.m3error : modelData.key === "allow" ? Theme.colors.m3primary : Theme.colors.m3tertiary
                enumLabels: root.modeWords
                onChangedTo: v => root.update(["permissions", modelData.key], v)
                onCleared: root.update(["permissions", modelData.key], undefined)
            }
        }
    }
    ColumnLayout {
        visible: root.part !== "perms"
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        // ── Every other option ──
        RowLayout {
            Layout.fillWidth: true
            Layout.topMargin: Theme.spacing.normal
            StyledText { text: I18n.tr("Tất cả tuỳ chọn (") + (root.allFields.length - 1) + ")"; font.weight: Font.Bold; color: Theme.colors.m3primary }
            Item { Layout.fillWidth: true }
            Chip { text: I18n.tr("Chỉ đã đặt"); icon: root.onlySet ? "check" : "filter_list"; selected: root.onlySet; onClicked: root.onlySet = !root.onlySet }
            TextBox { id: q; boxWidth: 220; placeholder: I18n.tr("Tìm (vd: model, hook, vim)…") }
            Connections { target: q; function onTextChanged() { root.query = q.text; } }
        }
        Repeater {
            model: S.search(root.allFields.filter(f => f.key !== "permissions"), root.query).filter(f => !root.onlySet || root.obj[f.key] !== undefined)
            ColumnLayout {
                id: fr
                required property var modelData
                readonly property var v: root.obj[modelData.key]
                readonly property bool open: root.openObjs[modelData.key] === true
                Layout.fillWidth: true
                spacing: 4
                SchemaField {
                    visible: fr.modelData.kind !== "object"
                    field: fr.modelData
                    value: fr.v
                    onChangedTo: val => root.update([fr.modelData.key], val)
                    onCleared: root.update([fr.modelData.key], undefined)
                }
                // objects (env, hooks, statusLine, sandbox, …): fold open, then their own fields or free keys
                StyledRect {
                    visible: fr.modelData.kind === "object"
                    Layout.fillWidth: true
                    implicitHeight: orow.implicitHeight + 16
                    radius: Theme.rounding.small
                    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                    border.width: fr.v !== undefined ? 1 : 0
                    border.color: Qt.alpha(Theme.colors.m3primary, 0.35)
                    RowLayout {
                        id: orow
                        anchors.left: parent.left; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
                        anchors.leftMargin: 8; anchors.rightMargin: 8
                        MaterialIcon { icon: fr.open ? "expand_more" : "chevron_right"; color: Theme.colors.m3primary }
                        ColumnLayout {
                            Layout.fillWidth: true; Layout.preferredWidth: 1; spacing: 0
                            StyledText { text: fr.modelData.key + (fr.v !== undefined ? "  {" + Object.keys(fr.v).length + "}" : ""); font.family: Theme.monoFamily; font.weight: Font.DemiBold }
                            StyledText { visible: text !== ""; Layout.fillWidth: true; text: fr.modelData.desc; size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap }
                        }
                        StyledText { visible: fr.v === undefined; text: I18n.tr("mặc định"); size: "small"; color: Theme.colors.m3outline }
                        IconButton { visible: fr.v !== undefined; icon: "restart_alt"; padding: 4; onClicked: root.update([fr.modelData.key], undefined) }
                    }
                    StateLayer {
                        onActivated: {
                            if (fr.v === undefined && fr.modelData.children.length === 0) root.update([fr.modelData.key], {});
                            const o = Object.assign({}, root.openObjs); o[fr.modelData.key] = !fr.open; root.openObjs = o;
                        }
                    }
                }
                // schema-described sub-fields
                Repeater {
                    model: fr.modelData.kind === "object" && fr.open ? fr.modelData.children : []
                    SchemaField {
                        required property var modelData
                        Layout.leftMargin: 20
                        field: modelData
                        value: fr.v ? fr.v[modelData.key] : undefined
                        onChangedTo: val => root.update([fr.modelData.key, modelData.key], val)
                        onCleared: root.update([fr.modelData.key, modelData.key], undefined)
                    }
                }
                // free-form keys: all of them for objects without listed keys, otherwise only the keys
                // the schema doesn't list (custom env vars, …)
                Loader {
                    Layout.fillWidth: true
                    Layout.leftMargin: 20
                    readonly property var extra: {
                        if (!fr.v || typeof fr.v !== "object") return ({});
                        const known = fr.modelData.children.map(c => c.key), o = {};
                        for (const k in fr.v) if (known.indexOf(k) < 0) o[k] = fr.v[k];
                        return o;
                    }
                    active: fr.modelData.kind === "object" && fr.open && fr.v !== undefined && (fr.modelData.children.length === 0 || true)
                    visible: active
                    source: active ? "JsonLevel.qml" : ""
                    onLoaded: { item.file = "claude"; item.path = [fr.modelData.key]; item.obj = Qt.binding(() => fr.modelData.children.length ? extra : (fr.v ?? {})); item.depth = 1; }
                }
            }
        }
    }
}
