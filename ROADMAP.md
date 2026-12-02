# PROJECT ROADMAP — Hoàng Đức Sell (hoangducdt-sell)

> **QUY TẮC VẬN HÀNH & TIẾT KIỆM TOKEN (BẮT BUỘC CHO AI AGENT):**
>
> 1. **Trạng thái:** `[ ]` = chưa làm / đang làm (ở các mục 1–4). Xong và đã kiểm thử → đánh `[x]` và **chuyển dòng sang `docs/DONE.md`** (không đọc file đó khi làm việc mới); nhật ký trong `docs/X.Y-*.md`.
> 2. **Nguyên tắc chỉ đọc tối thiểu (Strict Context Isolation):** Khi được yêu cầu làm mục `X.Y`, **CHỈ** đọc file spec được liên kết tại mục đó (`docs/X.Y-*.md`) và các file mã nguồn được liệt kê bên trong nó. **TUYỆT ĐỐI KHÔNG** đọc toàn bộ thư mục `docs/` hay các mục không liên quan. Cần tìm file khác: tra `docs/architecture.md` trước.
> 3. **Quy tắc giới hạn kích thước & Chia nhỏ (Atomic Task Rule):**
>    - Mỗi file trong `docs/` chỉ phục vụ **1 mục tiêu duy nhất**, độ dài tối đa **<= 120 dòng** (hoặc phạm vi tác động **<= 3 file code/config**).
>    - Nếu một mục vượt ngưỡng này khi lập kế hoạch hoặc thực thi, **BẮT BUỘC dừng lại và tách** thành các mục con (`X.Y.1`, `X.Y.2`...) cùng các file `docs/` tương ứng trước khi viết code.
> 4. **Cập nhật sau khi hoàn thành:** Ghi tiến độ/ghi chú kỹ thuật vào file `docs/X.Y-*.md` tương ứng (trạng thái `[x] Đã xong`), đánh `[x]` và chuyển dòng sang `docs/DONE.md`. Mẫu mục mới: `docs/_TEMPLATE.md`.
> 5. **Nhãn `CRITICAL`/`HIGH`/`MEDIUM`/`LOW`** cạnh một mục = mức độ theo `docs/4.3-pre-release-audit.md`; làm từ cao xuống thấp.

---

## 1. Kiến trúc lõi & Cài đặt (Shell / Installer)

- *(không có việc đang mở — đã xong: `docs/DONE.md`)*

## 2. Niri & Wayland Session

- *(không có việc đang mở — đã xong: `docs/DONE.md`)*

## 3. Giao diện Quickshell (Shell UI & Modules)

- [ ] `3.18.4` Vị trí / độ dày bar, dock riêng từng màn → `docs/3.18.4-screen-cfg-geometry.md`

## 4. Tối ưu & Kiểm định trước Release

- [ ] `4.7.8` Gộp cửa sổ widget/lớp nền, RSS qs `MEDIUM` → `docs/4.7.8-surfaces-rss.md`
- [ ] `4.7.9.1` bar.clock.dateStyle fallback `MEDIUM` → `docs/4.7.9.1-clock-datestyle.md`
- [ ] `4.7.9.2` Gộp general.terminal / launcher.terminal `MEDIUM` → `docs/4.7.9.2-terminal-key.md`
- [ ] `4.7.9.3` appearance.export.*: tắt gỡ, bật áp ngay `MEDIUM` → `docs/4.7.9.3-theme-export-toggle.md`
- [ ] `4.7.9.4` Dock chừa chỗ khi bar.screens loại màn `MEDIUM` → `docs/4.7.9.4-dock-reserve.md`
- [ ] `4.12` Bớt đánh thức lúc rảnh: df một lệnh, số cửa sổ lớp nền, CPU tụt bậc sau 14 phút `LOW` → `docs/4.12-idle-wakeups.md`
- [ ] `5.0` Đề xuất tính năng (danh sách chờ người dùng chọn) → `docs/5.0-feature-ideas.md`
- [ ] `4.5` Kiểm thử bằng chuột thật (người dùng) → `docs/4.5-manual-checks.md`
- [ ] `4.7` Độ bền, bảo mật & hiệu năng: phần LOW còn lại `LOW` → `docs/4.7-hardening.md`
