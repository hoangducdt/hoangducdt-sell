<div align="right">
  <a href="ACCESSIBILITY.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="ACCESSIBILITY.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="ACCESSIBILITY.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# Trợ năng — Hoàng Đức Sell

## Mục tiêu

Shell dùng được cho càng nhiều người càng tốt: chữ đọc rõ, chuyển động tắt được, việc hằng ngày làm được bằng
bàn phím. [WCAG 2.2](https://www.w3.org/TR/WCAG22/) là mốc tham chiếu cho độ tương phản; dự án **chưa** được kiểm định trợ năng độc
lập và không tuyên bố đạt chuẩn nào.

## Đang hỗ trợ

Bật trong **Cài đặt → Giao diện → Trợ năng** hoặc ô **Trợ năng** của bảng hệ thống:

- **Chữ lớn**: chữ của shell và ứng dụng GTK lên ít nhất 1,25 lần. Tỉ lệ giao diện và cỡ chữ của shell còn chỉnh riêng được.
- **Tương phản cao**: chữ trên nền của shell đạt ít nhất 7:1, bỏ kính mờ. Khi tắt, chữ vẫn đạt ít nhất 4,5:1.
- **Giảm chuyển động**: hiệu ứng tức thì, dừng chuyển động trang trí, video nền và hiệu ứng của niri.
- **Trình đọc màn hình Orca**: bật / tắt bằng `Mod+Alt+S`; cần gói `orca` (Cài đặt có nút Cài).

Công cụ khác:

- **Kính lúp** (`Mod+Alt+Z`): phóng 1–12 lần trên ảnh màn hình đóng băng, đảo màu, tăng tương phản.
- **Đọc chính tả** (`Mod+Alt+V`): nói, chữ gõ vào cửa sổ đang dùng.
- **Bàn phím ảo**: mở từ bảng hệ thống hoặc chip trên bar; cần gói `wtype`.
- **Âm thanh mono**: gộp hai kênh cho người nghe bằng một tai.
- **Bàn phím**: launcher, chuyển cửa sổ, menu nguồn, bảng phím tắt và chọn hình nền có phím điều khiển; phím tắt đổi được trong Cài đặt.

## Môi trường

CachyOS / Arch với niri và Quickshell theo [Yêu cầu](README.md#yêu-cầu). Trình đọc màn hình được nhắm tới là
Orca. Độ tương phản có test tự động; các phần khác kiểm bằng tay.

## Hạn chế đã biết

- Giao diện của shell **chưa khai báo tên và vai trò** cho trình đọc màn hình: Orca đọc được ứng dụng có hỗ trợ, nhưng không đọc đúng bar, panel và Cài đặt của shell.
- Nhiều nút trên bar, trong panel và trong Cài đặt chỉ bấm được bằng chuột hoặc cảm ứng; chưa chuyển được bằng phím Tab.
- Bật / tắt Orca và bàn phím ảo mới thử với bản giả của `orca` và `wtype`, **chưa kiểm chứng** với bản thật.
- Tương phản cao chỉ áp dụng cho shell, không đổi ứng dụng khác. Ứng dụng Qt có thể không theo cỡ chữ lớn.
- Kính lúp phóng ảnh tĩnh, không theo màn hình đang chạy.
- **Màn đăng nhập (SDDM, trình đăng nhập riêng của Sell) và màn khoá** cũng chưa khai báo tên, vai trò cho trình đọc màn hình, và trình đọc màn hình không chạy ở đó: người cần Orca để đăng nhập nên giữ trình đăng nhập mặc định của hệ thống và tắt khoá màn hình tự động. Bàn phím ảo của SDDM bật được trong Cài đặt → Đăng nhập.

## Báo rào cản

Gặp chỗ không dùng được: mở [issue trợ năng](https://github.com/hoangducdt/hoangducdt-sell/issues/new?template=accessibility.yml).
Nên có: việc bạn muốn làm, chỗ bị chặn, công cụ trợ năng đang dùng (tên, phiên bản). Viết bằng tiếng Việt,
tiếng Anh hoặc tiếng Trung đều được; không cần nói về tình trạng sức khoẻ của bạn.

Người bảo trì xem các báo cáo này; dự án do tình nguyện làm nên không hứa thời hạn sửa.

## Khi đóng góp

- Lấy màu, cỡ chữ và thời lượng hiệu ứng từ `Theme` để chữ lớn, tương phản cao và giảm chuyển động có tác dụng.
- Không truyền đạt thông tin chỉ bằng màu: kèm biểu tượng hoặc chữ.
- Phần mới nên dùng được bằng bàn phím, và đóng được bằng Esc.
- Đổi tính năng trợ năng thì cập nhật tài liệu này trong cùng commit.
