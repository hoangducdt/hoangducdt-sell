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

- *(đã xong: `docs/DONE.md`; đợt 2026-12-09/10 `5.54`–`5.73`, 2026-12-12 `5.74`, 2026-12-14 `5.75`, kiểm thật trên máy 2026-12-09/10)*
- Đợt 2026-12-14 (khảo sát các shell Wayland khác, 3 reviewer độc lập chấm): `5.76`–`5.85`, làm theo thứ tự dưới; xong mục nào chuyển sang `docs/DONE.md`.
- [ ] `5.77` Sao chép mã 2FA / OTP ngay trên thông báo
- [ ] `5.78` Chọn và ghim trình phát nhạc khi có nhiều MPRIS
- [ ] `5.79` Mốc idle / khoá / ngủ riêng khi chạy pin
- [ ] `5.80` Launcher: tìm tệp toàn máy (plocate / fd)
- [ ] `5.81` Tin Arch / CachyOS cần can thiệp tay trước khi cập nhật
- [ ] `5.82` Thông báo và lịch sử điều khiển bằng bàn phím
- [ ] `5.83` Template màu do người dùng định nghĩa cho app khác
- [ ] `5.84` Màn khoá: mở bằng vân tay song song mật khẩu
- [ ] `5.85` Xuất / nhập cấu hình shell, hỏi trước lệnh lạ

## 4. Tối ưu & Kiểm định trước Release

- *(không có việc đang mở — đã xong: `docs/DONE.md`; tag `v1.0.0` + Release + Discussions: `../hoangducdt-dot/docs/5.9-community-release.md`)*
