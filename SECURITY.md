<div align="right">
  <a href="SECURITY.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="SECURITY.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="SECURITY.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# Chính sách bảo mật — Hoàng Đức Sell

## Phiên bản được hỗ trợ

Chỉ bản mới nhất trên nhánh `main` được sửa lỗi bảo mật. Hãy cập nhật
(`git -C ~/.local/share/hoangducdt-sell pull --ff-only`) trước khi báo lỗi.

## Báo lỗi riêng tư

**Đừng mở issue công khai cho lỗi bảo mật.** Dùng tính năng báo lỗi riêng tư của GitHub:

1. Vào tab **Security** của repo
   [hoangducdt-sell](https://github.com/hoangducdt/hoangducdt-sell/security).
2. Chọn **Report a vulnerability** (Security Advisories) và gửi báo cáo.

Nên có: phiên bản (commit), các bước tái hiện, tác động (ai làm được gì), và cách sửa nếu bạn đã
nghĩ ra. Viết bằng tiếng Việt hoặc tiếng Anh đều được.

## Phạm vi

Trong phạm vi:

- **Bộ cài** `scripts/install.sh`: cách nó dùng `sudo`, gói cài qua `pacman`/`paru`, file nó ghi.
- **Helper chạy bằng root** trong `/usr/lib/hoangducdt`: `sddm-install`, `plymouth-video`, `nm-dns`, `lan-name`, `firewall`, `autologin`, `lid`, `drives`, `docker-dir`, `printers`, `login-ctl`
  (bản chép của `scripts/sddm-install.sh`, `scripts/plymouth-video.sh`, `scripts/nm-dns.sh`, `scripts/lan-name.sh`, `scripts/firewall.sh`, `scripts/autologin.sh`, `scripts/lid.sh`, `scripts/drives.sh`, `scripts/docker-dir.sh`, `scripts/printers.sh`, `scripts/login-ctl.sh`) và cách Settings gọi chúng qua `pkexec`.
- **Trình đăng nhập của Sell** (`login/`, chỉ khi đã cài): tiến trình C có root hỏi PAM và mở phiên, dịch vụ D-Bus, màn chào,
  màn cứu hộ, tệp PAM, luật polkit.
- **Polkit action** `org.hoangducdt.sell.policy` (`packages/polkit/`).
- **Script ghi cấu hình của người dùng**: `scripts/niri-cfg-write.sh`, `scripts/app-cfg-write.sh`,
  `scripts/niri-include.sh` và mọi chỗ shell ghi vào `~/.config`.
- **Khoá API của nhà cung cấp AI** trong keyring (`secret-tool`) và đường đi của chúng tới `curl`
  (`scripts/ai-request.sh`, `scripts/ai-models.sh`, `scripts/stt.sh`).
- **Ổ đám mây**: tiến trình nền `sell-onedrive` (OneDrive và Google Drive, mã trong `onedrive/`), token đăng nhập nó giữ, và
  việc nó gắn ổ, tải lên, tải về, xoá tệp.
- **Truy cập mạng**: Microsoft Graph, Google Drive, yêu cầu tới nhà cung cấp AI, thời tiết, lời bài hát, tải model whisper.
- Tab AI đọc file trong thư mục làm việc (`scripts/ai-files.sh`) và các hành động AI đề xuất.

Ngoài phạm vi: lỗi trong niri, Quickshell, Qt, SDDM, Plymouth hay gói AUR (báo cho dự án đó); việc
một người đã có quyền chạy lệnh trên tài khoản của bạn thay đổi được cấu hình của bạn.

## Thời gian phản hồi

Đây là dự án do một người duy trì ngoài giờ. Mục tiêu: xác nhận đã nhận trong khoảng 7 ngày, đánh giá
trong khoảng 14 ngày, và sửa lỗi nghiêm trọng sớm nhất có thể. Bạn sẽ được báo khi bản sửa lên `main`;
advisory được công bố sau đó, ghi công bạn nếu bạn muốn.

## Thiết kế bảo mật

- **Root chỉ qua helper thuộc root.** Các việc cần root của Settings (màn hình đăng nhập, video khởi động, DNS, tên card mạng, tường lửa,
  tự đăng nhập, gập máy, ổ đĩa) chạy bản chép thuộc root trong `/usr/lib/hoangducdt`, mỗi việc một polkit action (`auth_admin`) gắn với đúng
  đường dẫn đó. Settings không bao giờ chạy `pkexec bash` trên một file người dùng sửa được; `pkexec`
  bỏ môi trường nên helper luôn dùng đường dẫn hệ thống. Mỗi lần cài lại / cập nhật (`install.sh`, kể cả `--groups none`) chép lại helper khi bản trên máy
  khác repo, nên bản sửa cho helper tới được máy đã cài.
- **Ghi cấu hình an toàn.** File của người dùng chỉ ghi qua `scripts/niri-cfg-write.sh` (kiểm tra bằng
  `niri validate` trên bản sao trước khi ghi) và `scripts/app-cfg-write.sh` (kiểm tra cú pháp, chỉ ghi
  khi file vẫn là bản đã đọc, có khoá). Mỗi lần ghi đều sao lưu vào
  `~/.local/state/hoangducdt/*-backups`; symlink được giữ nguyên.
- **Khoá API không nằm trên dòng lệnh hay trong file cấu hình.** Khoá ở keyring, được đưa vào `curl`
  qua file descriptor (không lộ trong `/proc/*/cmdline`), và chỉ gửi qua `https://` (trừ
  `localhost`).
- **Token ổ đám mây chỉ tài khoản của bạn đọc được.** Token Google nằm trong keyring (keyring không nhận thì tạm ở tệp `0600`); token OneDrive nằm trong tệp quyền `0600`
  thuộc thư mục trạng thái của daemon.
- **Tải về được kiểm tra.** Model whisper tải về được kiểm tra sha256 trước khi dùng.
- **Mở khoá bằng vân tay qua PAM.** Màn khoá dùng tệp PAM riêng của shell (`assets/pam/sell-fprint`), không sửa `/etc/pam.d`; mật khẩu luôn dùng được.
- **Template màu chỉ ghi trong thư mục nhà.** `scripts/template-write.sh` kiểm đường dẫn thật (đã theo symlink) nằm trong `$HOME`; tệp không do nó ghi lần trước (so md5) được sao lưu trước khi ghi đè; danh sách md5 được khoá khi ghi.
- **Lệnh ngoài có giới hạn thời gian.** Tin Arch tải qua `https://` có giới hạn thời gian; `agy` và `fprintd-list` chạy kèm `timeout`.
- **Không có bí mật trong repo.** Không có khoá, token hay mật khẩu nào của người dùng được commit. Ngoại lệ có chủ ý: mã client Google
  loại ứng dụng máy tính trong `onedrive/internal/auth/google_app.go`; Google không coi mã loại này là bí mật, và nó không mở được dữ liệu nào khi chưa có người dùng đăng nhập. Cấu hình và lịch
  sử của bạn nằm ngoài repo (`~/.config/hoangducdt`, `~/.local/state/hoangducdt`).
- **Gỡ được.** `scripts/install.sh --uninstall` bỏ mọi dòng shell đã thêm vào cấu hình của bạn; bản
  sao lưu cho phép trả lại từng file.
