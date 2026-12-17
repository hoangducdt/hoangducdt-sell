<div align="right">
  <a href="ROADMAP.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="ROADMAP.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="ROADMAP.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# PROJECT ROADMAP — Hoàng Đức Sell (hoangducdt-sell)

> **QUY TẮC VẬN HÀNH & TIẾT KIỆM TOKEN (BẮT BUỘC CHO AI AGENT):**
>
> 1. **Trạng thái:** `[ ]` = chưa làm / đang làm (ở các mục 1–5). Xong và đã kiểm thử → đánh `[x]` và **chuyển dòng sang `docs/DONE.md`** (không đọc file đó khi làm việc mới); nhật ký trong `docs/X.Y-*.md`.
> 2. **Nguyên tắc chỉ đọc tối thiểu (Strict Context Isolation):** Khi được yêu cầu làm mục `X.Y`, **CHỈ** đọc file spec được liên kết tại mục đó (`docs/X.Y-*.md`) và các file mã nguồn được liệt kê bên trong nó. **TUYỆT ĐỐI KHÔNG** đọc toàn bộ thư mục `docs/` hay các mục không liên quan. Cần tìm file khác: tra `docs/architecture.md` trước.
> 3. **Quy tắc giới hạn kích thước & Chia nhỏ (Atomic Task Rule):**
>    - Mỗi file trong `docs/` chỉ phục vụ **1 mục tiêu duy nhất**, độ dài tối đa **<= 120 dòng và <= 15KB** (hoặc phạm vi tác động **<= 3 file code/config**).
>    - Nếu một mục vượt ngưỡng này khi lập kế hoạch hoặc thực thi, **BẮT BUỘC dừng lại và tách** thành các mục con (`X.Y.1`, `X.Y.2`...) cùng các file `docs/` tương ứng trước khi viết code.
> 4. **Cập nhật sau khi hoàn thành:** Ghi tiến độ/ghi chú kỹ thuật vào file `docs/X.Y-*.md` tương ứng (trạng thái `[x] Đã xong`), đánh `[x]` và chuyển dòng sang `docs/DONE.md`. Mẫu mục mới: `docs/_TEMPLATE.md`.
> 5. **Nhãn `CRITICAL`/`HIGH`/`MEDIUM`/`LOW`** cạnh một mục = mức độ theo `docs/4.3-pre-release-audit.md`; làm từ cao xuống thấp.
> 6. **Việc nhiều bước/nhiều phiên:** tệp mục có phần **"▶ LÀM TIẾP TỪ ĐÂY"** (đã xong, đang dở, tiến trình đang chạy, lệnh bước kế) — cập nhật mỗi lần commit và trước khi dừng. Không đánh lại số mục cũ; việc phát sinh ghi vào tệp của chính mục đó. Quy tắc chung đầy đủ: `AGENTS.md`.
> 7. **Thứ tự mục:** "Tối ưu & Kiểm định trước Release" luôn là mục cuối cùng; mục mới chèn trước nó.

---

## 1. Kiến trúc lõi & Cài đặt (Shell / Installer)

- *(không có việc đang mở — đã xong: `docs/DONE.md`)*

## 2. Niri & Wayland Session

- *(không có việc đang mở — đã xong: `docs/DONE.md`)*

## 3. Giao diện Quickshell (Shell UI & Modules)

- *(đã xong: `docs/DONE.md`; đợt 2026-12-09/10 `5.54`–`5.73`, 2026-12-12 `5.74`, 2026-12-14 `5.75`–`5.90`, 2026-12-15 `5.91`–`5.95` (kiểm thật 2026-12-15; `5.76`, `5.79`, `5.84`, `5.87`, `5.90`, `5.91` cần phần cứng / niri mới / SDDM, chưa kiểm), kiểm thật trên máy 2026-12-09/10)*

## 4. Tính năng

- [ ] `6.147` `MEDIUM` Hồ sơ theo game (RGB, HUD, tâm ngắm, nguồn, Không làm phiền, kiểu bàn phím) → `docs/6.147-game-profiles.md`
- [ ] `6.148` `MEDIUM` Báo cáo sau phiên chơi (thời gian, FPS, 1 % low, nhiệt độ, công suất) + lịch sử theo game → `docs/6.148-session-report.md`
- [ ] `6.149` `MEDIUM` Chip GitHub trên bar: CI + cảnh báo code-scanning của PR đang mở → `docs/6.149-github-chip.md`
- [ ] `6.150` `LOW` Thư viện game trong launcher (Steam, Heroic, Lutris; ảnh bìa, giờ chơi) → `docs/6.150-game-library.md`
- [ ] `6.151` `LOW` Chế độ sofa: điều khiển shell bằng tay cầm → `docs/6.151-couch-mode.md`
- [ ] `6.152` `LOW` Đèn RGB phản ứng theo sự kiện (nhạc, nhiệt độ, thông báo) → `docs/6.152-rgb-reactive.md`
- [ ] `6.153` `LOW` Bảng Docker trong dashboard (container, log, image) → `docs/6.153-docker-panel.md`
- [ ] `6.154` `LOW` Ô Wake-on-LAN trong bảng hệ thống → `docs/6.154-wake-on-lan.md`
- [ ] `6.142` `LOW` Ảnh xem trước cho cửa sổ xếp ô / ở workspace khác — chờ niri phát hành chụp cửa sổ + Quickshell hỗ trợ (kiểm 2026-12-17) → `docs/6.142-window-capture-wait.md`

## 5. Sửa lỗi audit lần 10 (2026-12-17)

- *(không có việc đang mở — đã xong: `docs/DONE.md`)*

## 6. Tối ưu & Kiểm định trước Release

- *(đã xong: `docs/DONE.md`; tag `v1.0.0` + Release + Discussions: `../hoangducdt-dot/docs/5.9-community-release.md`)*
