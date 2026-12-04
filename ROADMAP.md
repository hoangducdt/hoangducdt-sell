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

- *(không có việc đang mở — đã xong: `docs/DONE.md`)*

## 4. Tối ưu & Kiểm định trước Release

- [ ] `5.0` Tính năng mới + yêu cầu 2026-12-04 → `docs/5.0-feature-ideas.md`
- [ ] `5.28` Hiệu năng: chọn nguồn hiển thị, đồ thị nhiều nguồn, tiến trình rõ cột → `docs/5.28-perf-sources.md`
- [ ] `5.29` Bảng âm thanh lỗi hiển thị → `docs/5.29-audio-panel-layout.md`
- [ ] `5.30` Gộp hẹn giờ nguồn vào hẹn giờ + hẹn vào giờ cụ thể → `docs/5.30-timer-merge.md`
- [ ] `5.31` Video nền DP-1 bị cắt trên/dưới → `docs/5.31-wallpaper-crop.md`
- [ ] `5.32` Tooltip cho các nút của shell → `docs/5.32-tooltips.md`
- [ ] `5.33` Vòng chờ khi đổi hình nền video → `docs/5.33-wallpaper-loading.md`
- [ ] `5.34` Cài đặt: bấm ra ngoài ở màn khác cũng đóng → `docs/5.34-settings-click-outside.md`
- [ ] `5.35` Panel AI: nạp/giải phóng model, kéo thả ảnh → `docs/5.35-ai-models-drop.md`
- [ ] `5.36` Bảng hệ thống dính mép dưới → `docs/5.36-syspanel-bottom-edge.md`
- [ ] `5.37` Chế độ sáng: tương phản và hiệu ứng → `docs/5.37-light-mode.md`
- [ ] `5.38` Lịch không tự sang ngày mới + thêm sự kiện khi bấm ngày → `docs/5.38-calendar-today.md`
- [ ] `5.39` Equalizer / visualiser không về 0 khi hết nguồn phát → `docs/5.39-eq-idle-zero.md`
- [ ] `5.40` GPU luôn ≥ 30 % → `docs/5.40-gpu-idle.md`
- [ ] `4.3` Audit trước release (cả hai repo) sau khi xong 5.28–5.40 → `docs/4.3-pre-release-audit.md`
