# Hoàng Đức Sell — ghi chú cho Claude Code

Rule của dự án dùng chung cho mọi agent (Claude Code, Codex, Antigravity) nằm ở `AGENTS.md`, nạp ngay dưới đây. Sửa rule ở `AGENTS.md`; tệp này chỉ giữ phần riêng của Claude Code.

@AGENTS.md

## Riêng Claude Code

- Hook `.claude/settings.json` → `scripts/git-guard.js`: `SessionStart` chạy `session` (danh tính, `core.hooksPath`, tắt ký); `PreToolUse` chặn lệnh git / gh sai tác giả, đường vòng hook, ký tên agent trong nội dung GitHub, và ghi tệp cấu hình git bằng Write / Edit. Phiên mở ở thư mục chứa cả hai repo không nạp hook này: làm như dòng "git-guard lúc mở phiên" của bảng **Công cụ**.
- `CLAUDE.local.md` (gitignore) được nạp tự động; `/config` → Project instructions để mặc định (`AGENTS.md` đã được nạp qua dòng `@AGENTS.md` ở trên).
- Sub-agent: `model` / `effort` theo bảng **Công cụ** và quy tắc F.
