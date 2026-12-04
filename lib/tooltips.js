// Default tooltips for icon-only buttons (components/IconButton.qml): a Material icon name →
// what such a button does. Only icons with one clear meaning; a button whose icon means something
// else there sets its own `tooltip`. Values are Vietnamese keys of lib/i18n.js.

const ICON_TIPS = {
    delete: "Xoá", close: "Đóng", add: "Thêm", edit: "Sửa", save: "Lưu", undo: "Hoàn tác",
    restart_alt: "Về mặc định", refresh: "Làm mới", content_copy: "Sao chép", search: "Tìm kiếm",
    settings: "Cài đặt", arrow_back: "Quay lại", arrow_upward: "Lên trên", arrow_downward: "Xuống dưới",
    visibility: "Hiện", visibility_off: "Ẩn", folder_open: "Mở thư mục", upload: "Xuất ra tệp",
    download: "Tải xuống", eject: "Tháo an toàn", link_off: "Ngắt gắn kết",
    play_arrow: "Phát", pause: "Tạm dừng", stop: "Dừng", skip_previous: "Bài trước", skip_next: "Bài tiếp",
    shuffle: "Trộn bài", repeat: "Lặp lại", repeat_one: "Lặp một bài",
    clear_all: "Xoá tất cả", send: "Gửi", attach_file: "Đính kèm tệp", image: "Thêm ảnh", mic: "Micro",
    screenshot_region: "Chụp vùng màn hình", colorize: "Lấy màu trên màn hình",
    power_settings_new: "Nguồn", wallpaper: "Hình nền", smart_toy: "Trợ lý AI", construction: "Công cụ nhanh",
    open_in_new: "Mở", push_pin: "Ghim", expand_more: "Mở rộng", chevron_right: "Mở rộng", expand_less: "Thu gọn"
};

function forIcon(icon) {
    return Object.prototype.hasOwnProperty.call(ICON_TIPS, icon) ? ICON_TIPS[icon] : "";
}

if (typeof module !== "undefined") module.exports = { ICON_TIPS, forIcon };
