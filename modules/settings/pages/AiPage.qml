import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/ai.js" as A

ColumnLayout {
    id: page

    readonly property string p: Ai.provider
    spacing: Theme.spacing.small

    Component.onCompleted: { Ai.checkKeys(); OllamaLocal.watching = true; }
    Component.onDestruction: OllamaLocal.watching = false
    onPChanged: keyInput.text = ""

    SettingTabs {
        tabs: [{ label: I18n.tr("Trợ lý AI"), icon: "smart_toy" }, { label: "Ollama", icon: "memory", visible: OllamaLocal.installed }, { label: "Claude Code", icon: "terminal" }]

    ColumnLayout {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        SectionTitle { text: "Nhà cung cấp" }
        SettingRow {
            icon: "hub"; title: I18n.tr("Dịch vụ AI")
            Segmented {
                options: Object.keys(A.PROVIDERS).map(k => ({ value: k, label: ({ openai: "OpenAI", anthropic: "Claude", gemini: "Gemini", ollama: "Ollama", "claude-code": "Claude Code", codex: "Codex", antigravity: "Antigravity" })[k] ?? k }))
                value: page.p
                onPicked: v => Config.set("ai.provider", v)
            }
        }
        SettingRow {
            visible: A.isCli(page.p)
            icon: "terminal"; title: A.PROVIDERS[page.p].label
            description: (Ai.cliFound[page.p] ? I18n.tr("Chạy lệnh ") + A.PROVIDERS[page.p].cli + I18n.tr(" trong thư mục làm việc của cuộc trò chuyện, tiếp tục phiên của nó ở mỗi tin nhắn. Đăng nhập bằng chính CLI đó.")
                                             : I18n.tr("Chưa cài: không thấy lệnh ") + A.PROVIDERS[page.p].cli + I18n.tr(" trong PATH."))
        }
        SettingRow {
            visible: !A.isCli(page.p)
            icon: "link"; title: I18n.tr("Địa chỉ dịch vụ"); description: page.p === "openai" ? I18n.tr("Dùng được cho OpenRouter, LM Studio, Groq… (API tương thích OpenAI)") : A.PROVIDERS[page.p].label
            TextBox { boxWidth: 360; text: Config.get("ai.providers." + page.p + ".endpoint", A.PROVIDERS[page.p].endpoint); onCommitted: t => Config.set("ai.providers." + page.p + ".endpoint", t.trim() || A.PROVIDERS[page.p].endpoint) }
        }
        SettingRow {
            icon: "neurology"; title: "Model"
            description: A.isCli(page.p) ? I18n.tr("Trống = model mặc định của CLI") : ""
            TextBox { boxWidth: 260; text: Config.get("ai.providers." + page.p + ".model", A.PROVIDERS[page.p].model); onCommitted: t => Config.set("ai.providers." + page.p + ".model", t.trim() || A.PROVIDERS[page.p].model) }
        }
        SettingRow {
            visible: A.PROVIDERS[page.p].needsKey
            icon: "key"; title: I18n.tr("Khoá API")
            description: Ai.keys[page.p] ? I18n.tr("Đã lưu trong ví khoá của hệ thống. Nhập khoá mới để thay.") : I18n.tr("Chưa có khoá. Khoá được lưu trong ví khoá của hệ thống, không ghi vào tệp cài đặt.")
            StyledRect {
                implicitWidth: 300; implicitHeight: 36; radius: Theme.rounding.full
                color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
                TextInput {
                    id: keyInput
                    Keys.onPressed: e => EmacsKeys.handle(keyInput, e, [], true)
                    anchors.fill: parent
                    anchors.leftMargin: Theme.padding.large
                    anchors.rightMargin: Theme.padding.large
                    verticalAlignment: TextInput.AlignVCenter
                    echoMode: TextInput.Password
                    color: Theme.colors.m3onSurface
                    font.family: Theme.fontFamily
                    font.pixelSize: Theme.fontSize.normal
                    onAccepted: if (text) { Ai.saveKey(page.p, text); text = ""; }
                }
            }
            Chip { text: I18n.tr("Lưu"); selected: true; onClicked: if (keyInput.text) { Ai.saveKey(page.p, keyInput.text); keyInput.text = ""; } }
        }

        SectionTitle { text: "Quyền" }
        SettingRow {
            icon: "bolt"; title: I18n.tr("Cho phép AI đề xuất thao tác hệ thống")
            description: I18n.tr("Chỉ các thao tác cố định (wifi, bluetooth, âm lượng, hình nền, theme, DND, ánh sáng đêm, mở app). Mỗi lần đều phải bấm xác nhận. Chạy lệnh shell: bật thêm Chế độ hệ thống bên dưới.")
            StyledSwitch { checked: Ai.allowActions; onToggled: Config.set("ai.allowActions", checked) }
        }
        SettingRow {
            enabled: Ai.allowActions
            opacity: enabled ? 1 : 0.5
            icon: "terminal"; title: I18n.tr("Chế độ hệ thống (nâng cao)")
            description: I18n.tr("AI được đề xuất chạy lệnh shell bất kỳ trong thư mục làm việc. Mỗi lệnh chỉ chạy khi bạn bấm Chạy; lệnh có sudo mở trong terminal để bạn tự nhập mật khẩu; lệnh nguy hiểm được tô đỏ.")
            CfgSwitch { key: "ai.systemMode"; def: false }
        }
        SettingRow {
            icon: "history"; title: I18n.tr("Số tin nhắn gửi kèm"); description: I18n.tr("Ngữ cảnh gửi cho AI mỗi lần hỏi")
            CfgSlider { from: 2; to: 50; stepSize: 1; key: "ai.historyMessages"; def: 20 }
        }
        SettingRow {
            enabled: Ai.allowActions; opacity: enabled ? 1 : 0.5
            icon: "hourglass_bottom"; title: I18n.tr("Giới hạn thời gian một lệnh"); description: I18n.tr("Lệnh AI đề xuất chạy quá lâu thì bị dừng")
            CfgSlider { from: 10; to: 600; stepSize: 10; suffix: " s"; key: "ai.commandTimeout"; def: 120 }
        }

        SettingRow {
            icon: "width"; title: I18n.tr("Độ rộng bảng AI")
            CfgSlider { from: 380; to: 1000; stepSize: 10; suffix: " px"; key: "ai.panelWidth"; def: 640 }
        }

        SettingRow {
            icon: "translate"; title: I18n.tr("Dịch chữ trên màn hình sang")
            description: I18n.tr("Tự chọn: chữ Việt → English, còn lại → tiếng Việt · mở bằng trình mở ứng dụng")
            Segmented {
                options: [{ value: "auto", label: I18n.tr("Tự chọn") }, { value: "vi", label: I18n.tr("Tiếng Việt") }, { value: "en", label: "English" }, { value: "zh", label: "中文" }, { value: "ja", label: "日本語" }, { value: "ko", label: "한국어" }]
                value: String(Config.get("screenshot.translateTo", "auto")); onPicked: v => Config.set("screenshot.translateTo", v)
            }
        }

        SettingRow {
            icon: "style"; title: I18n.tr("Bộ thẻ Anki")
            description: I18n.tr("Ctrl+bấm một từ trên màn dịch → tra nghĩa → Thẻ Anki (cần Anki đang mở + add-on AnkiConnect)")
            TextBox { boxWidth: 200; placeholder: "Default"; text: Config.get("screenshot.ankiDeck", "Default"); onCommitted: t => Config.set("screenshot.ankiDeck", t.trim() || "Default") }
        }

        SectionTitle { text: "Hạn mức AI trên thanh trạng thái" }
        SettingRow {
            visible: !!AiUsage.have.claude
            icon: "data_usage"; title: I18n.tr("Chip Claude Code")
            description: I18n.tr("Mô-đun thanh trạng thái \"Hạn mức AI\": % cửa sổ căng nhất (5 giờ / tuần), hỏi bằng claude /usage — không cần mở phiên")
            CfgSwitch { key: "aiUsage.claude"; def: true }
        }
        SettingRow {
            visible: !!AiUsage.have.codex
            icon: "data_usage"; title: I18n.tr("Chip Codex")
            description: I18n.tr("Hỏi codex app-server, không cần mở phiên; Codex cũ: đọc nhật ký phiên trên máy")
            CfgSwitch { key: "aiUsage.codex"; def: true }
        }
        SettingRow {
            visible: !!AiUsage.have.agy
            icon: "data_usage"; title: I18n.tr("Chip Antigravity")
            description: I18n.tr("agy usage — cần đăng nhập Antigravity CLI")
            CfgSwitch { key: "aiUsage.antigravity"; def: true }
        }
        SettingRow {
            id: hookRow
            visible: !!AiUsage.have.claude
            icon: "terminal"; title: I18n.tr("Cập nhật hạn mức Claude Code qua statusline (tuỳ chọn)")
            description: AiUsage.hookError !== "" ? I18n.tr("Lỗi: ") + AiUsage.hookError
                : I18n.tr("Không bắt buộc: chip tự hỏi claude /usage theo chu kỳ bên dưới. Bật thì statusLine trong ~/.claude/settings.json chạy script của shell (cập nhật ngay sau mỗi câu trả lời trong terminal, rồi chạy statusline cũ của bạn); tắt thì trả lại như cũ. Có bản sao lưu.")
            Component.onCompleted: { AiUsage.refresh(); AiUsage.checkHook(); }
            StyledSwitch { enabled: !AiUsage.hookBusy; real: AiUsage.claudeHooked; onToggled: AiUsage.setHook(checked) }
        }
        SettingRow {
            visible: !!(AiUsage.have.agy || AiUsage.have.claude || AiUsage.have.codex)
            icon: "schedule"; title: I18n.tr("Hỏi hạn mức AI mỗi")
            description: I18n.tr("agy usage, claude /usage, codex app-server hỏi máy chủ của chúng (~1–2 giây CPU mỗi lần), không cần mở phiên")
            CfgSlider { from: 1; to: 30; stepSize: 1; suffix: I18n.tr(" phút"); key: "aiUsage.agyMinutes"; def: 5 }
        }

        SectionTitle { text: "Giọng nói" }
        SettingRow {
            icon: "record_voice_over"; title: I18n.tr("Nhận giọng nói bằng")
            description: Voice.engine === "local" ? (Voice.hasWhisper ? I18n.tr("whisper.cpp trên máy (riêng tư, không cần mạng)") : I18n.tr("Chưa cài whisper.cpp — bấm Cài (có thể hỏi mật khẩu)")) : I18n.tr("OpenAI Whisper API (dùng khoá API OpenAI đã lưu)")
            InstallChip { visible: Voice.engine === "local" && !Voice.hasWhisper; packages: ["whisper-cpp"]; onInstalled: Voice.check() }
            Segmented { options: [{ value: "local", label: I18n.tr("Trên máy") }, { value: "openai", label: "OpenAI API" }]; value: Voice.engine; onPicked: v => Config.set("ai.voice.engine", v) }
        }
        SettingRow {
            icon: "translate"; title: I18n.tr("Ngôn ngữ nói")
            Segmented { options: [{ value: "auto", label: I18n.tr("Tự nhận") }, { value: "vi", label: I18n.tr("Tiếng Việt") }, { value: "en", label: "English" }, { value: "zh", label: "中文" }]; value: Voice.lang; onPicked: v => Config.set("ai.voice.lang", v) }
        }
        SettingRow {
            visible: Voice.engine === "local"
            icon: "neurology"; title: "Model whisper"
            description: Voice.state === "downloading" ? I18n.tr("Đang tải…") : Voice.hasModel ? I18n.tr("Đã có: ") + Voice.modelFile.replace(Paths.home, "~") : I18n.tr("Chưa tải (tiny ~75MB · base ~150MB · small ~470MB; small nhận tiếng Việt tốt hơn)")
            Segmented { options: [{ value: "tiny", label: "tiny" }, { value: "base", label: "base" }, { value: "small", label: "small" }]; value: Voice.modelName; onPicked: v => Config.set("ai.voice.model", v) }
            Chip { visible: !Voice.hasModel; text: Voice.state === "downloading" ? I18n.tr("Đang tải…") : I18n.tr("Tải model"); icon: "download"; onClicked: Voice.download() }
        }
        SettingRow {
            icon: "send"; title: I18n.tr("Tự gửi sau khi nói xong"); description: I18n.tr("Trong khung trò chuyện với AI")
            CfgSwitch { key: "ai.voice.autoSend"; def: false }
        }
        SettingRow {
            icon: "keyboard_voice"; title: I18n.tr("Đọc chính tả vào ứng dụng")
            description: (Dictation.key !== "" ? I18n.tr("Nhấn %1 rồi nói; Esc hoặc nhấn lại để dừng.").arg(Dictation.key) : I18n.tr("Chưa có phím tắt nào — đặt ở trang Phím tắt."))
                + " " + (Dictation.to === "copy" ? I18n.tr("Chữ được chép vào clipboard.") : Osk.available ? I18n.tr("Chữ được gõ vào cửa sổ đang dùng lúc bắt đầu; cửa sổ đã đổi thì chép vào clipboard.") : I18n.tr("Chưa có wtype nên chữ được chép vào clipboard."))
            InstallChip { visible: Dictation.to === "type" && !Osk.available; packages: ["wtype"]; onInstalled: Osk.check() }
            Segmented { options: [{ value: "type", label: I18n.tr("Gõ vào cửa sổ") }, { value: "copy", label: I18n.tr("Chép vào clipboard") }]; value: Dictation.to; onPicked: v => Config.set("ai.voice.dictateTo", v) }
        }
        StyledText { visible: Voice.error !== ""; text: Voice.error; color: Theme.colors.m3error; size: "small"; Layout.fillWidth: true; wrapMode: Text.Wrap }
    }

    ColumnLayout {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        SectionTitle { text: "Ollama trên máy" }
        SettingRow {
            visible: OllamaLocal.installed
            icon: "memory"; title: I18n.tr("Dịch vụ Ollama")
            description: OllamaLocal.error || (OllamaLocal.active ? I18n.tr("Đang chạy") : I18n.tr("Đã dừng — trợ lý dùng Ollama sẽ không trả lời"))
            Chip { visible: OllamaLocal.active; text: I18n.tr("Khởi động lại"); icon: "restart_alt"; enabled: !OllamaLocal.busy; onClicked: OllamaLocal.service("restart") }
            StyledSwitch { real: OllamaLocal.active; enabled: !OllamaLocal.busy; onToggled: OllamaLocal.service(checked ? "start" : "stop") }
        }
        SettingRow {
            visible: OllamaLocal.installed
            icon: "power_settings_new"; title: I18n.tr("Tự chạy Ollama khi khởi động")
            StyledSwitch { real: OllamaLocal.enabled; enabled: !OllamaLocal.busy; onToggled: OllamaLocal.service(checked ? "enable" : "disable") }
        }
        SettingRow {
            visible: OllamaLocal.installed
            icon: "folder"; title: I18n.tr("Thư mục model")
            description: OllamaLocal.dir + (OllamaLocal.total ? " · " + OllamaLocal.total : "")
            Chip { text: I18n.tr("Mở"); icon: "folder_open"; onClicked: Qt.openUrlExternally("file://" + OllamaLocal.dir) }
        }
        SettingRow {
            visible: OllamaLocal.installed
            icon: "download"; title: I18n.tr("Tải model Ollama")
            description: OllamaLocal.pulling ? OllamaLocal.pulling + " · " + (OllamaLocal.pullText || I18n.tr("Đang bắt đầu…")) + (OllamaLocal.pullPercent >= 0 ? " · " + OllamaLocal.pullPercent + "%" : "")
                : I18n.tr("Tên trong thư viện Ollama, vd llama3.2, qwen2.5:7b, gemma3 — mỗi model vài GB")
            InputPill {
                id: pullName
                visible: !OllamaLocal.pulling
                implicitWidth: 220; implicitHeight: 36; fontSize: Theme.fontSize.normal
                placeholder: "llama3.2"
                onAccepted: pullGo.clicked()
            }
            Chip { id: pullGo; visible: !OllamaLocal.pulling; text: I18n.tr("Tải"); icon: "download"; selected: true
                   onClicked: { const e = OllamaLocal.pull(pullName.text); if (e) OllamaLocal.error = e; else pullName.text = ""; } }
            Chip { visible: OllamaLocal.pulling !== ""; text: I18n.tr("Huỷ"); icon: "close"; onClicked: OllamaLocal.cancelPull() }
            Chip { text: I18n.tr("Thư viện"); icon: "open_in_new"; onClicked: Qt.openUrlExternally("https://ollama.com/library") }
        }
        StyledText {
            visible: OllamaLocal.installed && OllamaLocal.models.length === 0
            Layout.leftMargin: Theme.padding.extraLarge
            text: OllamaLocal.active ? I18n.tr("Chưa có model nào — tải một model ở trên") : I18n.tr("Bật dịch vụ để xem các model")
            color: Theme.colors.m3onSurfaceVariant
        }
        Repeater {
            model: OllamaLocal.installed ? OllamaLocal.models : []
            SettingRow {
                id: modelRow
                required property var modelData
                readonly property var inMem: OllamaLocal.loaded.find(l => l.name === modelData.name) ?? null
                readonly property bool inUse: Config.get("ai.provider", "ollama") === "ollama" && Config.get("ai.providers.ollama.model", A.PROVIDERS.ollama.model) === modelData.name
                property bool confirmDelete: false
                Layout.leftMargin: Theme.padding.extraLarge
                icon: "neurology"; title: modelData.name
                description: [modelData.size, modelData.modified, inMem ? I18n.tr("Đang nạp: ") + inMem.processor : "", inUse ? I18n.tr("Trợ lý đang dùng") : ""].filter(x => x).join(" · ")
                Chip { visible: !modelRow.inUse; text: I18n.tr("Dùng cho trợ lý"); onClicked: { Config.set("ai.providers.ollama.model", modelRow.modelData.name); Config.set("ai.provider", "ollama"); } }
                IconButton { visible: modelRow.inMem !== null; icon: "eject"; padding: 4; tooltip: I18n.tr("Giải phóng bộ nhớ"); onClicked: OllamaLocal.unload(modelRow.modelData.name) }
                IconButton {
                    icon: modelRow.confirmDelete ? "delete_forever" : "delete"; padding: 4
                    tooltip: modelRow.confirmDelete ? I18n.tr("Bấm lần nữa để xoá") : I18n.tr("Xoá model")
                    enabled: !OllamaLocal.busy
                    onClicked: { if (modelRow.confirmDelete) OllamaLocal.remove(modelRow.modelData.name); else modelRow.confirmDelete = true; }
                }
            }
        }
    }

    SettingTabs {
        tabs: [{ label: I18n.tr("Cài đặt"), icon: "tune" }, { label: "settings.json", icon: "data_object" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            StyledText {
                visible: AppCfg.message !== ""
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"
                text: AppCfg.message
                color: AppCfg.messageOk ? Theme.colors.m3primary : Theme.colors.m3error
            }
            StyledText { text: I18n.tr("Chỉ dẫn chung · ~/.claude/CLAUDE.md"); font.weight: Font.Bold; color: Theme.colors.m3primary }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Claude Code đọc file này ở mọi dự án (luật làm việc, phong cách trả lời, quy ước git…).") + (AppCfg.exists.claudemd ? "" : I18n.tr(" Chưa có file — gõ nội dung rồi bấm Lưu để tạo."))
            }
            StyledRect {
                Layout.fillWidth: true
                implicitHeight: Math.max(160, Math.min(420, md.implicitHeight + 24))
                radius: Theme.rounding.normal
                color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
                border.width: md.activeFocus ? 2 : 0
                border.color: Theme.colors.m3primary
                Flickable {
                    anchors.fill: parent
                    anchors.margins: 12
                    contentHeight: md.implicitHeight
                    clip: true
                    TextEdit {
                        id: md
                        width: parent.width
                        text: AppCfg.text("claudemd")
                        wrapMode: TextEdit.Wrap
                        selectByMouse: true
                        color: Theme.colors.m3onSurface
                        selectionColor: Theme.colors.m3primary
                        font.family: Theme.monoFamily
                        font.pixelSize: Theme.fontSize.normal
                    }
                }
            }
            RowLayout {
                Layout.fillWidth: true
                StyledText { Layout.fillWidth: true; visible: md.text !== AppCfg.text("claudemd"); text: I18n.tr("Chưa lưu"); size: "small"; color: Theme.colors.m3tertiary }
                Chip { text: I18n.tr("Hoàn tác"); icon: "undo"; visible: md.text !== AppCfg.text("claudemd"); onClicked: md.text = AppCfg.text("claudemd") }
                Chip { text: I18n.tr("Lưu"); icon: "save"; selected: true; enabled: md.text !== AppCfg.text("claudemd"); onClicked: { const t = md.text; AppCfg.edit("claudemd", () => t.endsWith("\n") ? t : t + "\n"); } }
            }
            ClaudeSettings { part: "perms" }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            ClaudeSettings { part: "options" }
        }
    }
    }
}
