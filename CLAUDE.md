# Hoàng Đức Sell — ghi chú cho phiên làm việc

Desktop shell Quickshell 0.3.2 (QML thuần, **không** plugin C++, không `quickshell-git`) cho niri 26.04 + kitty, CachyOS. Trả lời người dùng bằng tiếng Việt, ngắn gọn.

## Ngân sách phiên — ƯU TIÊN CAO NHẤT (trên mọi quy tắc khác)

1. **Ngưỡng dừng:** ngữ cảnh đạt **≥ 90%** (cửa sổ ~400K token), hoặc giới hạn lượt (5 giờ) **≥ 95%**, hoặc giới hạn tuần **≥ 98%** → **dừng ngay** việc đang làm (chỉ làm tiếp bước 2–3 dưới đây). Khi **gần** các ngưỡng này: tuyệt đối không gọi sub-agent làm việc tốn nhiều token (audit, đo dài, quét rộng).
2. **Trước khi dừng:** cập nhật đầy đủ `ROADMAP.md` + `docs/X.Y-*.md`: việc đã xong / đang làm (làm tới đâu, file nào đang sửa dở) / cần làm tiếp / tiến trình đang chạy (lệnh, PID, file kết quả). Việc dở thì commit kèm ghi chú "đang làm" — không để thay đổi chưa commit.
3. **Prompt bàn giao:** cuối lượt ghi cho người dùng **một prompt cụ thể** (khối code) để họ `/clear` hoặc mở phiên mới rồi dán vào là làm tiếp không gián đoạn: mục ROADMAP, file docs cần đọc, bước kế tiếp, lệnh kiểm tra, tiến trình đang chạy.
4. **Tiết kiệm:** việc đơn giản / ít tư duy (đọc-tìm mã, đổi tên, sửa tài liệu, chạy đo theo kịch bản có sẵn, tóm tắt log) giao cho sub-agent với model rẻ hơn (`model: "sonnet"` hoặc `"haiku"`); để dành token cho việc chính (chẩn đoán, thiết kế, sửa lỗi khó).

## Bắt đầu phiên

- Đọc **`ROADMAP.md`**: làm mục `[ ]` đầu tiên (mức cao trước). Chỉ đọc file `docs/X.Y-*.md` của mục đó và các file nó liệt kê; cần tìm thêm thì tra `docs/architecture.md`, không quét cả repo.
- Dự án chỉ viết về chính nó: tên các dự án tham khảo chỉ xuất hiện trong `CREDITS.md`.

## Chạy & kiểm tra

- Chạy: `qs -n -c hoangducdt` (symlink `~/.config/quickshell/hoangducdt` → repo, từ `scripts/link.sh`). Phiên thật đang dùng shell này; nếu chưa chạy: `setsid -f qs -c hoangducdt > <scratchpad>/real.log 2>&1`. Shell tự nạp lại khi sửa file QML (`touch shell.qml` để ép); **sửa `lib/*.js` phải khởi động lại hẳn** (`qs -c hoangducdt kill` rồi chạy lại) — Quickshell giữ bản JS cũ qua reload. Xem lỗi trong log đó.
- Dữ liệu: `~/.config/hoangducdt/config.json`, `~/.local/state/hoangducdt/`, `~/.cache/hoangducdt/`.
- Logic thuần ở `lib/*.js` (chạy cả QML lẫn node), test `node --test tests/`. Lint QML `scripts/lint.sh`.
- Kiểm tra trên máy thật chỉ bằng chụp màn hình (`grim`) + IPC: `qs -c hoangducdt ipc call shell state|settingsPage <tên>|settingsSearch <từ>|toggle <panel>`, `config set <khoá> '<json>'`. **Không** gửi phím/chuột giả lập (wtype…) vào phiên thật (trừ khi người dùng cho phép).
- Cần bấm chuột / thử mà không đụng phiên thật (đang đo, đang dùng): niri lồng cô lập `setsid -f scripts/dev-nested.sh` (D-Bus, config/state/cache, runtime dir riêng; `systemctl` tắt/ngủ bị chặn), rồi `eval "$(scripts/dev-nested.sh --env)"` → `qs ipc -p "$SELL_REPO/shell.qml" call …`, `grim`, chuột ảo `"$SELL_NESTED/vptr" W H m X Y c` (chỉ vào niri lồng). Shell lồng chạy thẳng từ repo, tự nạp lại khi sửa QML.
- Sửa trang Settings → chạy `node scripts/gen-settings-index.js` (test báo nếu quên).

## Bản đồ kiến trúc (`docs/architecture.md`)

- **Tìm tài liệu/file liên quan: tra 2 sơ đồ trong `docs/architecture.md` trước** (mindmap cấu trúc + flowchart luồng dữ liệu), rồi chỉ mở đúng thư mục/file đó — không quét toàn bộ repo (tốn token).
- **Mỗi khi thêm tính năng mới, đổi cấu trúc thư mục hoặc sửa luồng xử lý chính: cập nhật ngay 2 sơ đồ** trong `docs/architecture.md` (cùng commit với thay đổi). Mindmap tối đa 3 cấp, nhánh ngắn gọn.

## Quy tắc

1. **Test trước, sửa đúng nguyên nhân gốc**: viết test tái hiện (phải thấy fail) rồi mới sửa; không ẩn cảnh báo, không đoán — đọc mã/tài liệu trước.
2. **Mỗi việc xong**: lint + test + chụp màn hình kiểm tra → **commit** → ghi nhật ký vào `docs/X.Y-*.md`, đánh `[x]` và chuyển dòng của mục từ `ROADMAP.md` sang `docs/DONE.md` (việc mới: thêm mục + file từ `docs/_TEMPLATE.md`). Không để việc dở chưa commit cuối lượt.
3. **Reviewer = Pre-release Audit 5 sub-agent** (thay cho reviewer đơn lẻ): sau mỗi đợt tính năng lớn và trước mỗi lần release, gọi **5 sub-agent song song, độc lập, chỉ đọc** (Code & Reliability · Security & Privilege · Environment & Compatibility · End-User UX & Docs · Performance & Resource) audit **cả hai** repo hoangducdt-sell/hoangducdt-dot, theo **toàn văn** `docs/4.3-pre-release-audit.md` (bản khắt khe): mỗi reviewer nộp **bảng phủ file**, đi **hết bảng kiểm bắt buộc** của vai trò, **chạy thật chỉ đọc** trên máy có cài (đo ≥ 10 phút, ảnh `grim`), ≥ 10 giả thuyết đã bác, kiểm hồi quy `docs/DONE.md`; phát hiện có file/dòng + kịch bản + `CONFIRMED/PLAUSIBLE` + test cần viết. Thiếu phần nào → `INCOMPLETE`, chạy lại agent đó; `READY` chỉ khi 0 CRITICAL/HIGH và đủ mọi phần. Không sửa repo/khởi động lại shell trong lúc audit. Mọi `[CRITICAL]/[HIGH]` sửa có test (fail trước); còn lại sửa hoặc đưa vào ROADMAP. Lỗi lọt audit → thêm dòng kiểm vào bảng kiểm.
4. **Commit — tác giả là người dùng, không phải Claude**: commit/PR đứng tên **người dùng**: danh tính git của máy (`git config user.name/user.email`) nếu đó là người thật. Nếu danh tính là `Claude`, `…@anthropic.com` hoặc trống (máy đám mây): lấy từ **tài khoản GitHub đang liên kết** — `gh api user` hoặc công cụ GitHub MCP `get_me` — rồi `git config user.name "<name|login>"` + `git config user.email "<id>+<login>@users.noreply.github.com"` (trong repo); không lấy được thì **hỏi** người dùng. **Chỉ** dùng `Claude <noreply@anthropic.com>` khi người dùng cho phép rõ ràng (rồi `git config hoangducdt.allowClaudeAuthor true`). Hook `.claude/settings.json` → `scripts/git-guard.js` tự làm việc này lúc mở phiên và **chặn** commit/push sai tác giả — không lách hook. Không tự đặt tác giả theo kiểu khác (`--author`, `-c user.*`, `GIT_AUTHOR_*`), không ghi tên/email cụ thể vào repo; không thêm "Co-Authored-By: Claude", link phiên hay "Generated with Claude" ở commit/PR/comment. PR mở ở trạng thái sẵn sàng.
5. **File của người dùng** (nhiều cái là symlink vào `~/dotfiles`): chỉ ghi qua `scripts/niri-cfg-write.sh` (niri, kiểm tra trên bản sao trước khi ghi) và `scripts/app-cfg-write.sh` (Claude/starship/fish/kitty); cả hai sao lưu vào `~/.local/state/hoangducdt/*-backups`. Test dùng cây thư mục cô lập (`cp -rL`), không bao giờ đụng cấu hình thật. Sửa trực tiếp dotfiles phải hỏi trước.
6. Giao diện lấy giá trị từ `Theme` (`qs.theme`), cấu hình qua `Config.get/set` (`qs.config`), chuỗi hiển thị qua `I18n.tr("…tiếng Việt…")` (`qs.services`). Chọn kiểu/giá trị bằng ô xem trước trực quan, không dùng danh sách thả xuống.
7. Quickshell 0.3.2: inline `component X:` không dùng được (gốc PanelWindow, và cả file component thường — báo "X is not a type") → tách file riêng; `Repeater` trong Singleton không tạo gì → dùng `Instantiator`; `set`/`unset` không đặt được làm tên signal.
