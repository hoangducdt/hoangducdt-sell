<div align="right">
  <a href="ROADMAP.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="ROADMAP.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="ROADMAP.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# PROJECT ROADMAP — Hoàng Đức Sell (hoangducdt-sell)

> **QUY TẮC VẬN HÀNH & TIẾT KIỆM TOKEN (BẮT BUỘC CHO AI AGENT):**
>
> 1. **Trạng thái:** `[ ]` = chưa làm / đang làm (ở các mục 1–4). Xong và đã kiểm thử → đánh `[x]` và **chuyển dòng sang `docs/DONE.md`** (không đọc file đó khi làm việc mới); nhật ký trong `docs/X.Y-*.md`.
> 2. **Nguyên tắc chỉ đọc tối thiểu (Strict Context Isolation):** Khi được yêu cầu làm mục `X.Y`, **CHỈ** đọc file spec được liên kết tại mục đó (`docs/X.Y-*.md`) và các file mã nguồn được liệt kê bên trong nó. **TUYỆT ĐỐI KHÔNG** đọc toàn bộ thư mục `docs/` hay các mục không liên quan. Cần tìm file khác: tra `docs/architecture.md` trước.
> 3. **Quy tắc giới hạn kích thước & Chia nhỏ (Atomic Task Rule):**
>    - Mỗi file trong `docs/` chỉ phục vụ **1 mục tiêu duy nhất**, độ dài tối đa **<= 120 dòng và <= 15KB** (hoặc phạm vi tác động **<= 3 file code/config**).
>    - Nếu một mục vượt ngưỡng này khi lập kế hoạch hoặc thực thi, **BẮT BUỘC dừng lại và tách** thành các mục con (`X.Y.1`, `X.Y.2`...) cùng các file `docs/` tương ứng trước khi viết code.
> 4. **Cập nhật sau khi hoàn thành:** Ghi tiến độ/ghi chú kỹ thuật vào file `docs/X.Y-*.md` tương ứng (trạng thái `[x] Đã xong`), đánh `[x]` và chuyển dòng sang `docs/DONE.md`. Mẫu mục mới: `docs/_TEMPLATE.md`.
> 5. **Nhãn `CRITICAL`/`HIGH`/`MEDIUM`/`LOW`** cạnh một mục = mức độ theo `docs/4.3-pre-release-audit.md`; làm từ cao xuống thấp.
> 6. **Việc nhiều bước/nhiều phiên:** tệp mục có phần **"▶ LÀM TIẾP TỪ ĐÂY"** (đã xong, đang dở, tiến trình đang chạy, lệnh bước kế) — cập nhật mỗi lần commit và trước khi dừng. Không đánh lại số mục cũ; việc phát sinh ghi vào tệp của chính mục đó. Quy tắc chung đầy đủ: `CLAUDE.md`.

---

## 1. Kiến trúc lõi & Cài đặt (Shell / Installer)

- *(không có việc đang mở — đã xong: `docs/DONE.md`)*

## 2. Niri & Wayland Session

- *(không có việc đang mở — đã xong: `docs/DONE.md`)*

## 3. Giao diện Quickshell (Shell UI & Modules)

- (Đợt 2026-12-09: so sánh với các shell Wayland khác + 4 sub-agent bỏ phiếu; làm theo thứ tự dưới.)
- [ ] `5.54` Chế độ Tập trung: Không làm phiền + ẩn bar/dock + Pomodoro → `docs/5.54-focus-mode.md`
- [ ] `5.55` Tự bật chế độ game (toàn màn hình / danh sách app) → `docs/5.55-auto-game-mode.md`
- [ ] `5.56` Bảng lệnh: hành động shell, niri, trang Cài đặt trong launcher → `docs/5.56-command-palette.md`
- [ ] `5.57` Clipboard: bỏ qua mật khẩu + ghim mục → `docs/5.57-clipboard-secrets-pin.md`
- [ ] `5.58` Thông báo: trả lời ngay trong thông báo → `docs/5.58-notif-inline-reply.md`
- [ ] `5.59` Trợ năng: giảm chuyển động + tương phản cao → `docs/5.59-reduce-motion-contrast.md`
- [ ] `5.60` Bản đồ cột workspace cuộn trên bar → `docs/5.60-niri-column-map.md`

## 4. Tối ưu & Kiểm định trước Release

- [ ] `4.3` Audit trước release (cả hai repo, quy tắc) — lần 5 (2026-12-06/07) `NEEDS FIXES` → đã sửa (`4.25*`, dot `4.28*`); lần 6 chờ người dùng bảo → `docs/4.3-pre-release-audit.md` (nhật ký các đợt: `docs/4.3.2-audit-log.md`)
- [ ] `4.3.1` `HIGH` Audit lần 5 (sau dot `4.15` + `4.21` + `4.20`; gồm cả đợt cộng đồng: dot `4.18`–`4.21`, shell `4.24`) (lịch sử đã reset, `v1.0.0`, 2026-12-06) → `docs/4.3.1-audit5-and-history-reset.md`
- *(tag + Release + Discussions, sau khi tạo lại repo: `../hoangducdt-dot/ROADMAP.md` — `5.9`)*
