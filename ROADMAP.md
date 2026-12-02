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

- [ ] `4.7.1` Dừng video nền khi bắt đầu mờ màn (Flip event timeout) `MEDIUM` → `docs/4.7.1-idle-dim-video.md`
- [ ] `4.7.2` niri-cfg-write.sh: khoá trước khi validate, thêm --expect `MEDIUM` → `docs/4.7.2-niri-cfg-write-lock.md`
- [ ] `4.7.3` sddm-install.sh: khe TOCTOU symlink `MEDIUM` → `docs/4.7.3-sddm-toctou.md`
- [ ] `4.7.4` AI: gắn tệp/web lần hai khi lần đầu chưa xong `MEDIUM` → `docs/4.7.4-ai-attach-race.md`
- [ ] `4.7.5` Claude Code edits/auto bắt buộc thư mục làm việc `MEDIUM` → `docs/4.7.5-claude-workdir.md`
- [ ] `4.7.6` nmcli parseDevices: externally / VPN / modem `MEDIUM` → `docs/4.7.6-nmcli-devices.md`
- [ ] `4.7.7` SysInfo AMD: runtime_status + chọn dGPU `MEDIUM` → `docs/4.7.7-sysinfo-amd.md`
- [ ] `4.7.8` Gộp cửa sổ widget/lớp nền, RSS qs `MEDIUM` → `docs/4.7.8-surfaces-rss.md`
- [ ] `4.7.9` Khoá cấu hình trùng / fallback sai `MEDIUM` → `docs/4.7.9-config-fallbacks.md`
- [ ] `4.12` Bớt đánh thức lúc rảnh: df một lệnh, số cửa sổ lớp nền, CPU tụt bậc sau 14 phút `LOW` → `docs/4.12-idle-wakeups.md`
- [ ] `5.0` Đề xuất tính năng (danh sách chờ người dùng chọn) → `docs/5.0-feature-ideas.md`
- [ ] `4.5` Kiểm thử bằng chuột thật (người dùng) → `docs/4.5-manual-checks.md`
- [ ] `4.7` Độ bền, bảo mật & hiệu năng: phần LOW còn lại `LOW` → `docs/4.7-hardening.md`
