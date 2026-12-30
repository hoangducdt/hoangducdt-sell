const GROUPS = { file: "Tệp", edit: "Sửa", lines: "Dòng", find: "Tìm", go: "Đi tới", text: "Đổi chữ", tabs: "Tab", view: "Xem", tools: "Công cụ", settings: "Cài đặt" };
const COMMANDS = [
    ["new", "file", "Tab mới", "ctrl+n ctrl+t"], ["open", "file", "Mở tệp", "ctrl+o"], ["recent", "file", "Mở gần đây…", ""], ["reopen", "file", "Mở lại tab vừa đóng", "ctrl+shift+t"], ["folder", "file", "Mở trong trình quản lý tệp", "", "Mở nơi chứa tệp"], ["term", "file", "Mở terminal ở đây", "", "Mở nơi chứa tệp"],
    ["tree", "file", "Xem thư mục ở bảng bên", "", "Mở nơi chứa tệp"], ["openWith", "file", "Mở bằng ứng dụng khác…", ""], ["save", "file", "Lưu", "ctrl+s"], ["saveAs", "file", "Lưu thành", "ctrl+shift+s"], ["saveCopy", "file", "Lưu một bản sao thành…", ""], ["saveAll", "file", "Lưu tất cả", "ctrl+alt+s"],
    ["rename", "file", "Đổi tên…", ""], ["trash", "file", "Chuyển vào thùng rác", ""], ["reload", "file", "Nạp lại từ đĩa", ""], ["print", "file", "In…", "ctrl+p"], ["sessionSave", "file", "Lưu danh sách tab ra tệp…", "", "Danh sách tab"], ["sessionLoad", "file", "Mở danh sách tab từ tệp…", "", "Danh sách tab"],
    ["hex", "file", "Xem dạng hex", ""], ["close", "file", "Đóng tab", "ctrl+w"], ["closeAll", "file", "Đóng tất cả", "", "Đóng nhiều tab"], ["closeOthers", "file", "Đóng các tab khác", "", "Đóng nhiều tab"], ["closeLeft", "file", "Đóng các tab bên trái", "", "Đóng nhiều tab"],
    ["closeRight", "file", "Đóng các tab bên phải", "", "Đóng nhiều tab"], ["closeUnchanged", "file", "Đóng các tab không có thay đổi", "", "Đóng nhiều tab"], ["closeUnpinned", "file", "Đóng các tab không ghim", "", "Đóng nhiều tab"], ["quit", "file", "Đóng cửa sổ, giữ mọi thứ đang mở", "ctrl+q"],
    ["undo", "edit", "Hoàn tác", "ctrl+z"], ["redo", "edit", "Làm lại", "ctrl+y ctrl+shift+z"], ["cut", "edit", "Cắt", "ctrl+x shift+delete"], ["copy", "edit", "Sao chép", "ctrl+c ctrl+insert"], ["paste", "edit", "Dán", "ctrl+v shift+insert"], ["all", "edit", "Chọn tất cả", "ctrl+a"],
    ["begin", "edit", "Bắt đầu / kết thúc vùng chọn", ""], ["beginColumn", "edit", "Bắt đầu / kết thúc vùng chọn theo cột", ""], ["stamp:short", "edit", "Ngày giờ ngắn", "", "Chèn"], ["stamp:long", "edit", "Ngày giờ dài", "", "Chèn"], ["stamp:custom", "edit", "Ngày giờ theo mẫu…", "", "Chèn"],
    ["chars", "edit", "Ký tự đặc biệt…", "", "Chèn"], ["clips", "edit", "Lịch sử clipboard", "", "Chèn"], ["pasteHtml", "edit", "Dán mã HTML", "", "Chèn"], ["pasteRtf", "edit", "Dán mã RTF", "", "Chèn"], ["copyPath", "edit", "Đường dẫn đầy đủ", "", "Chép tên tệp"], ["copyName", "edit", "Tên tệp", "", "Chép tên tệp"],
    ["copyDir", "edit", "Đường dẫn thư mục", "", "Chép tên tệp"], ["copyNames", "edit", "Tên mọi tệp đang mở", "", "Chép tên tệp"], ["copyPaths", "edit", "Đường dẫn mọi tệp đang mở", "", "Chép tên tệp"], ["sameNext", "edit", "Chọn thêm chỗ giống tiếp theo", "ctrl+shift+d", "Chọn chỗ giống"],
    ["sameAll", "edit", "Chọn mọi chỗ giống", "ctrl+shift+l", "Chọn chỗ giống"], ["sameNext:i", "edit", "Chỗ tiếp theo, không phân biệt hoa thường", "", "Chọn chỗ giống"], ["sameNext:w", "edit", "Chỗ tiếp theo, cả từ", "", "Chọn chỗ giống"],
    ["sameNext:iw", "edit", "Chỗ tiếp theo, cả từ, không phân biệt hoa thường", "", "Chọn chỗ giống"], ["sameAll:i", "edit", "Mọi chỗ, không phân biệt hoa thường", "", "Chọn chỗ giống"], ["sameAll:w", "edit", "Mọi chỗ, cả từ", "", "Chọn chỗ giống"],
    ["sameAll:iw", "edit", "Mọi chỗ, cả từ, không phân biệt hoa thường", "", "Chọn chỗ giống"], ["sameUndo", "edit", "Bỏ chỗ vừa chọn thêm", "", "Chọn chỗ giống"], ["sameSkip", "edit", "Bỏ qua chỗ này, chọn chỗ tiếp theo", "", "Chọn chỗ giống"], ["caretUp", "edit", "Thêm con trỏ ở dòng trên", "alt+shift+up", "Nhiều con trỏ"],
    ["caretDown", "edit", "Thêm con trỏ ở dòng dưới", "alt+shift+down", "Nhiều con trỏ"], ["caretEnds", "edit", "Đặt con trỏ ở cuối mỗi dòng đã chọn", "alt+shift+i", "Nhiều con trỏ"], ["column", "edit", "Chèn chữ hoặc dãy số vào mọi con trỏ", "alt+c", "Nhiều con trỏ"], ["complete", "edit", "Gợi ý từ", "ctrl+space", "Tự điền"],
    ["completePath", "edit", "Đường dẫn tệp", "ctrl+alt+space", "Tự điền"], ["params", "edit", "Xem tham số của hàm", "ctrl+shift+space", "Tự điền"], ["comment", "edit", "Bật / tắt chú thích dòng", "ctrl+/", "Chú thích"], ["commentOn", "edit", "Thêm chú thích dòng", "", "Chú thích"],
    ["commentOff", "edit", "Bỏ chú thích dòng", "", "Chú thích"], ["commentBlock", "edit", "Bật / tắt chú thích khối", "ctrl+shift+/", "Chú thích"], ["blockOn", "edit", "Thêm chú thích khối", "", "Chú thích"], ["blockOff", "edit", "Bỏ chú thích khối", "", "Chú thích"],
    ["pickedOpen", "edit", "Mở tệp có tên này", "", "Phần đang chọn"], ["pickedFolder", "edit", "Mở thư mục chứa tệp có tên này", "", "Phần đang chọn"], ["pickedWeb", "edit", "Tìm trên mạng", "", "Phần đang chọn"], ["pickedHide", "edit", "Che bằng ô đen", "", "Phần đang chọn"],
    ["lock", "edit", "Khoá tab này, không cho sửa", "", "Chỉ đọc"], ["lockAll", "edit", "Khoá mọi tab", "", "Chỉ đọc"], ["unlockAll", "edit", "Mở khoá mọi tab", "", "Chỉ đọc"], ["fileLock", "edit", "Đổi quyền chỉ đọc của tệp trên đĩa", "", "Chỉ đọc"],
    ["duplicate", "lines", "Nhân đôi dòng", "ctrl+d"], ["dropRows", "lines", "Xoá dòng", "ctrl+shift+k"], ["rowsUp", "lines", "Đưa dòng lên", "alt+up"], ["rowsDown", "lines", "Đưa dòng xuống", "alt+down"], ["rowAbove", "lines", "Thêm dòng trống phía trên", "ctrl+shift+return"],
    ["rowBelow", "lines", "Thêm dòng trống phía dưới", "ctrl+return"], ["indent", "lines", "Thụt vào", "ctrl+]"], ["outdent", "lines", "Thụt ra", "ctrl+["], ["line:join", "lines", "Nối các dòng", "ctrl+j"], ["splitRows", "lines", "Ngắt dòng dài…", ""], ["line:sortUp", "lines", "Sắp xếp A → Z", "", "Sắp xếp"],
    ["line:sortDown", "lines", "Sắp xếp Z → A", "", "Sắp xếp"], ["line:sortLooseUp", "lines", "A → Z, không phân biệt hoa thường", "", "Sắp xếp"], ["line:sortLooseDown", "lines", "Z → A, không phân biệt hoa thường", "", "Sắp xếp"], ["line:sortCodeUp", "lines", "Theo mã ký tự, tăng dần", "", "Sắp xếp"],
    ["line:sortCodeDown", "lines", "Theo mã ký tự, giảm dần", "", "Sắp xếp"], ["line:sortNumber", "lines", "Sắp xếp theo số", "", "Sắp xếp"], ["line:sortNumberDown", "lines", "Theo số, giảm dần", "", "Sắp xếp"], ["line:sortLength", "lines", "Sắp xếp theo độ dài", "", "Sắp xếp"],
    ["line:sortLengthDown", "lines", "Theo độ dài, giảm dần", "", "Sắp xếp"], ["line:reverse", "lines", "Đảo thứ tự dòng", "", "Sắp xếp"], ["line:shuffle", "lines", "Xáo trộn dòng", "", "Sắp xếp"], ["line:unique", "lines", "Bỏ dòng trùng", "", "Bỏ dòng"],
    ["line:uniqueNext", "lines", "Bỏ dòng trùng nằm liền nhau", "", "Bỏ dòng"], ["line:dropEmpty", "lines", "Bỏ dòng trống", "", "Bỏ dòng"], ["line:dropBare", "lines", "Bỏ dòng trống, giữ dòng có dấu cách", "", "Bỏ dòng"], ["line:trimEnd", "lines", "Xoá khoảng trắng cuối dòng", "", "Khoảng trắng"],
    ["line:trimStart", "lines", "Xoá khoảng trắng đầu dòng", "", "Khoảng trắng"], ["line:trimBoth", "lines", "Xoá khoảng trắng hai đầu", "", "Khoảng trắng"], ["line:trimJoin", "lines", "Xoá khoảng trắng hai đầu rồi nối dòng", "", "Khoảng trắng"], ["line:toSpaces", "lines", "Đổi tab thành dấu cách", "", "Khoảng trắng"],
    ["line:toTabs", "lines", "Đổi dấu cách đầu dòng thành tab", "", "Khoảng trắng"], ["line:toTabsAll", "lines", "Đổi mọi dấu cách thành tab", "", "Khoảng trắng"],
    ["find", "find", "Tìm", "ctrl+f"], ["replace", "find", "Thay thế", "ctrl+h"], ["findNext", "find", "Chỗ khớp sau", "f3"], ["findPrev", "find", "Chỗ khớp trước", "shift+f3"], ["pickedNext", "find", "Tìm chữ đang chọn, chỗ sau", "ctrl+f3"], ["pickedPrev", "find", "Tìm chữ đang chọn, chỗ trước", "ctrl+shift+f3"],
    ["findFiles", "find", "Tìm, thay trong thư mục", "ctrl+shift+f"], ["findTabs", "find", "Tìm, thay trong các tab đang mở", ""], ["hitNext", "find", "Kết quả sau trong danh sách", "f4"], ["hitPrev", "find", "Kết quả trước trong danh sách", "shift+f4"], ["findCode", "find", "Tìm ký tự theo khoảng mã…", ""], ["tint:1", "find", "Mọi chỗ giống, màu 1", "", "Tô màu chữ"],
    ["tint:2", "find", "Mọi chỗ giống, màu 2", "", "Tô màu chữ"], ["tint:3", "find", "Mọi chỗ giống, màu 3", "", "Tô màu chữ"], ["tint:4", "find", "Mọi chỗ giống, màu 4", "", "Tô màu chữ"], ["tint:5", "find", "Mọi chỗ giống, màu 5", "", "Tô màu chữ"], ["tintOne:1", "find", "Chỉ chỗ này, màu 1", "", "Tô màu chữ"],
    ["tintOne:2", "find", "Chỉ chỗ này, màu 2", "", "Tô màu chữ"], ["tintOne:3", "find", "Chỉ chỗ này, màu 3", "", "Tô màu chữ"], ["tintOne:4", "find", "Chỉ chỗ này, màu 4", "", "Tô màu chữ"], ["tintOne:5", "find", "Chỉ chỗ này, màu 5", "", "Tô màu chữ"], ["tintOff:1", "find", "Bỏ màu 1", "", "Bỏ tô màu"],
    ["tintOff:2", "find", "Bỏ màu 2", "", "Bỏ tô màu"], ["tintOff:3", "find", "Bỏ màu 3", "", "Bỏ tô màu"], ["tintOff:4", "find", "Bỏ màu 4", "", "Bỏ tô màu"], ["tintOff:5", "find", "Bỏ màu 5", "", "Bỏ tô màu"], ["tintOff:0", "find", "Bỏ mọi màu", "", "Bỏ tô màu"], ["tintNext:1", "find", "Chỗ sau, màu 1", "", "Tới chỗ tô màu"],
    ["tintNext:2", "find", "Chỗ sau, màu 2", "", "Tới chỗ tô màu"], ["tintNext:3", "find", "Chỗ sau, màu 3", "", "Tới chỗ tô màu"], ["tintNext:4", "find", "Chỗ sau, màu 4", "", "Tới chỗ tô màu"], ["tintNext:5", "find", "Chỗ sau, màu 5", "", "Tới chỗ tô màu"],
    ["tintNext:6", "find", "Chỗ sau, màu của ô tìm", "", "Tới chỗ tô màu"], ["tintPrev:1", "find", "Chỗ trước, màu 1", "", "Tới chỗ tô màu"], ["tintPrev:2", "find", "Chỗ trước, màu 2", "", "Tới chỗ tô màu"], ["tintPrev:3", "find", "Chỗ trước, màu 3", "", "Tới chỗ tô màu"],
    ["tintPrev:4", "find", "Chỗ trước, màu 4", "", "Tới chỗ tô màu"], ["tintPrev:5", "find", "Chỗ trước, màu 5", "", "Tới chỗ tô màu"], ["tintPrev:6", "find", "Chỗ trước, màu của ô tìm", "", "Tới chỗ tô màu"], ["tintCopy:1", "find", "Chép chữ màu 1", "", "Chép chữ tô màu"],
    ["tintCopy:2", "find", "Chép chữ màu 2", "", "Chép chữ tô màu"], ["tintCopy:3", "find", "Chép chữ màu 3", "", "Chép chữ tô màu"], ["tintCopy:4", "find", "Chép chữ màu 4", "", "Chép chữ tô màu"], ["tintCopy:5", "find", "Chép chữ màu 5", "", "Chép chữ tô màu"],
    ["tintCopy:6", "find", "Chép chữ có màu của ô tìm", "", "Chép chữ tô màu"], ["tintCopy:0", "find", "Chép chữ của mọi màu", "", "Chép chữ tô màu"],
    ["goto", "go", "Đi tới dòng", "ctrl+g"], ["bracket", "go", "Tới dấu ngoặc cùng cặp", "ctrl+b"], ["pairSelect", "go", "Chọn phần trong cặp ngoặc", "ctrl+alt+b"], ["mark", "go", "Đánh dấu dòng", "ctrl+f2", "Dấu dòng"], ["markNext", "go", "Dấu tiếp theo", "f2", "Dấu dòng"],
    ["markPrev", "go", "Dấu trước", "shift+f2", "Dấu dòng"], ["markClear", "go", "Bỏ mọi dấu", "", "Dấu dòng"], ["markFlip", "go", "Đảo dấu", "", "Dấu dòng"], ["markCut", "go", "Cắt các dòng có dấu", "", "Dấu dòng"], ["markCopy", "go", "Chép các dòng có dấu", "", "Dấu dòng"],
    ["markPaste", "go", "Dán đè lên các dòng có dấu", "", "Dấu dòng"], ["markDrop", "go", "Xoá các dòng có dấu", "", "Dấu dòng"], ["markKeep", "go", "Xoá các dòng không có dấu", "", "Dấu dòng"], ["newsNext", "go", "Chỗ vừa sửa tiếp theo", "", "Chỗ vừa sửa"], ["newsPrev", "go", "Chỗ vừa sửa trước", "", "Chỗ vừa sửa"],
    ["newsClear", "go", "Xoá dấu các chỗ vừa sửa", "", "Chỗ vừa sửa"],
    ["nextTab", "tabs", "Tab sau", "ctrl+tab ctrl+pagedown"], ["prevTab", "tabs", "Tab trước", "ctrl+shift+backtab ctrl+pageup"], ["firstTab", "tabs", "Tab đầu tiên", ""], ["lastTab", "tabs", "Tab cuối cùng", ""], ["tabList", "tabs", "Chọn tab…", "ctrl+shift+o"], ["pin", "tabs", "Ghim / bỏ ghim tab", ""],
    ["tabStart", "tabs", "Đưa về đầu", "", "Chuyển tab"], ["tabEnd", "tabs", "Đưa về cuối", "", "Chuyển tab"], ["tabLeft", "tabs", "Đưa sang trái", "ctrl+shift+pageup", "Chuyển tab"], ["tabRight", "tabs", "Đưa sang phải", "ctrl+shift+pagedown", "Chuyển tab"], ["other", "tabs", "Mở tab này ở khung bên kia", "", "Chuyển tab"],
    ["clone", "tabs", "Mở thêm ở khung bên kia", "", "Chuyển tab"], ["window", "tabs", "Mở trong cửa sổ mới", "", "Chuyển tab"], ["tabTint:1", "tabs", "Vàng", "", "Màu tab"], ["tabTint:2", "tabs", "Xanh lá", "", "Màu tab"], ["tabTint:3", "tabs", "Xanh dương", "", "Màu tab"], ["tabTint:4", "tabs", "Cam", "", "Màu tab"],
    ["tabTint:5", "tabs", "Tím", "", "Màu tab"], ["tabTint:0", "tabs", "Bỏ màu", "", "Màu tab"], ["tabSort:name", "tabs", "Tên A → Z", "", "Xếp tab theo"], ["tabSort:-name", "tabs", "Tên Z → A", "", "Xếp tab theo"], ["tabSort:path", "tabs", "Đường dẫn A → Z", "", "Xếp tab theo"],
    ["tabSort:-path", "tabs", "Đường dẫn Z → A", "", "Xếp tab theo"], ["tabSort:type", "tabs", "Loại A → Z", "", "Xếp tab theo"], ["tabSort:-type", "tabs", "Loại Z → A", "", "Xếp tab theo"], ["tabSort:size", "tabs", "Dài dần", "", "Xếp tab theo"], ["tabSort:-size", "tabs", "Ngắn dần", "", "Xếp tab theo"],
    ["tabSort:time", "tabs", "Sửa cũ trước", "", "Xếp tab theo"], ["tabSort:-time", "tabs", "Sửa mới trước", "", "Xếp tab theo"],
    ["palette", "view", "Mọi lệnh", "ctrl+shift+p f1"], ["bar", "view", "Thanh menu", ""], ["full", "view", "Toàn màn hình", "f11"], ["calm", "view", "Chỉ hiện chữ", "shift+f11"], ["floating", "view", "Cửa sổ nổi trên các cửa sổ khác", ""], ["wrap", "view", "Tự xuống dòng", "alt+z"],
    ["hidden", "view", "Hiện ký tự ẩn", "", "Hiện ký hiệu"], ["ends", "view", "Dấu cuối dòng", "", "Hiện ký hiệu"], ["guides", "view", "Vạch thụt dòng", "", "Hiện ký hiệu"], ["wrapMark", "view", "Dấu chỗ tự xuống dòng", "", "Hiện ký hiệu"], ["symbols", "view", "Danh sách hàm", "f12", "Bảng bên cạnh"],
    ["docs", "view", "Danh sách tab", "", "Bảng bên cạnh"], ["files", "view", "Cây thư mục", "", "Bảng bên cạnh"], ["filesPick", "view", "Chọn thư mục cho cây…", "", "Bảng bên cạnh"], ["map", "view", "Bản đồ tài liệu", "", "Bảng bên cạnh"], ["split", "view", "Chia đôi", "ctrl+\\"],
    ["focusOther", "view", "Sang khung bên kia", "f6"], ["syncRows", "view", "Cuộn dọc cùng nhau", "", "Cuộn hai khung"], ["syncColumns", "view", "Cuộn ngang cùng nhau", "", "Cuộn hai khung"], ["hideRows", "view", "Ẩn các dòng đang chọn", "alt+h", "Gập"], ["fold", "view", "Gập / mở khối", "ctrl+shift+[", "Gập"],
    ["foldAll", "view", "Gập mọi khối", "alt+0", "Gập"], ["unfoldAll", "view", "Mở mọi khối", "alt+shift+0", "Gập"], ["foldLevel:1", "view", "Gập cấp 1", "", "Gập"], ["foldLevel:2", "view", "Gập cấp 2", "", "Gập"], ["foldLevel:3", "view", "Gập cấp 3", "", "Gập"], ["foldLevel:4", "view", "Gập cấp 4", "", "Gập"],
    ["foldLevel:5", "view", "Gập cấp 5", "", "Gập"], ["foldLevel:6", "view", "Gập cấp 6", "", "Gập"], ["foldLevel:7", "view", "Gập cấp 7", "", "Gập"], ["foldLevel:8", "view", "Gập cấp 8", "", "Gập"], ["unfoldLevel:1", "view", "Mở cấp 1", "", "Gập"], ["unfoldLevel:2", "view", "Mở cấp 2", "", "Gập"],
    ["unfoldLevel:3", "view", "Mở cấp 3", "", "Gập"], ["unfoldLevel:4", "view", "Mở cấp 4", "", "Gập"], ["unfoldLevel:5", "view", "Mở cấp 5", "", "Gập"], ["unfoldLevel:6", "view", "Mở cấp 6", "", "Gập"], ["unfoldLevel:7", "view", "Mở cấp 7", "", "Gập"], ["unfoldLevel:8", "view", "Mở cấp 8", "", "Gập"],
    ["bigger", "view", "Chữ to hơn", "ctrl+= ctrl++ ctrl+shift+=", "Cỡ chữ"], ["smaller", "view", "Chữ nhỏ hơn", "ctrl+-", "Cỡ chữ"], ["normal", "view", "Cỡ chữ gốc", "ctrl+0", "Cỡ chữ"], ["summary", "view", "Thông tin tệp…", ""], ["tail", "view", "Theo dõi tệp đang được ghi thêm", ""],
    ["case:upper", "text", "CHỮ HOA", "ctrl+shift+u"], ["case:lower", "text", "chữ thường", "ctrl+u"], ["case:title", "text", "Hoa Đầu Mỗi Từ", ""], ["case:titleKeep", "text", "Hoa đầu mỗi từ, giữ chữ hoa đang có", ""], ["case:sentence", "text", "Hoa đầu câu", ""],
    ["case:sentenceKeep", "text", "Hoa đầu câu, giữ chữ hoa đang có", ""], ["case:invert", "text", "Đảo hoa thường", ""], ["case:random", "text", "Hoa thường ngẫu nhiên", ""], ["encoding", "text", "Đổi bảng mã khi lưu", ""], ["readAs", "text", "Đọc lại bằng bảng mã khác", ""], ["eol", "text", "Đổi kiểu xuống dòng", ""],
    ["code:base64", "text", "Mã hoá Base64", "", "Mã hoá"], ["code:unbase64", "text", "Giải mã Base64", "", "Mã hoá"], ["code:url", "text", "Mã hoá URL", "", "Mã hoá"], ["code:unurl", "text", "Giải mã URL", "", "Mã hoá"], ["code:hex", "text", "Đổi sang hex", "", "Mã hoá"], ["code:unhex", "text", "Đổi từ hex", "", "Mã hoá"],
    ["code:html", "text", "Mã hoá ký tự HTML", "", "Mã hoá"], ["code:unhtml", "text", "Giải mã ký tự HTML", "", "Mã hoá"],
    ["language", "tools", "Ngôn ngữ tô màu", ""], ["languages", "tools", "Ngôn ngữ tự thêm…", ""], ["json", "tools", "Trình bày JSON", "ctrl+alt+j", "JSON / XML"], ["jsonSmall", "tools", "Thu gọn JSON", "", "JSON / XML"], ["xml", "tools", "Trình bày XML", "ctrl+alt+x", "JSON / XML"],
    ["hash", "tools", "Mã băm MD5 / SHA", "", "Mã băm"], ["hashFiles", "tools", "Mã băm của tệp…", "", "Mã băm"], ["count", "tools", "Đếm chữ, từ, dòng", ""], ["compare", "tools", "So sánh với…", "", "So sánh"], ["compareStop", "tools", "Thôi so sánh", "", "So sánh"],
    ["diffPushRight", "tools", "Chép khối sang phải", "", "So sánh"], ["diffPushLeft", "tools", "Chép khối sang trái", "", "So sánh"], ["diffFolders", "tools", "So sánh thư mục…", "", "So sánh"], ["diffGit", "tools", "So sánh thay đổi Git", "", "So sánh"], ["diffMerge3", "tools", "Gộp 3 chiều / Xung đột…", "", "So sánh"],
    ["diffNext", "tools", "Chỗ khác tiếp theo", "f8", "So sánh"], ["diffPrev", "tools", "Chỗ khác trước", "shift+f8", "So sánh"], ["record", "tools", "Ghi macro / dừng ghi", "ctrl+shift+r", "Macro"], ["play", "tools", "Phát macro", "ctrl+shift+e", "Macro"], ["playMany", "tools", "Phát macro nhiều lần", "", "Macro"],
    ["macroSave", "tools", "Lưu macro vừa ghi…", "", "Macro"], ["macroRun", "tools", "Phát macro đã lưu…", "", "Macro"], ["macroDrop", "tools", "Xoá macro đã lưu…", "", "Macro"], ["command", "tools", "Chạy lệnh…", "f5"],
    ["suggest", "settings", "Tự gợi ý từ khi gõ mã", ""], ["autoPair", "settings", "Tự đóng ngoặc và dấu nháy", ""], ["autoIndent", "settings", "Tự thụt dòng khi xuống dòng", ""], ["spaces", "settings", "Phím Tab chèn dấu cách", ""], ["tabWidth", "settings", "Độ rộng tab…", ""],
    ["newAs", "settings", "Bảng mã và kiểu xuống dòng cho tệp mới…", ""], ["backup", "settings", "Giữ bản cũ mỗi lần lưu", ""], ["keys", "settings", "Đổi phím tắt…", ""], ["keysReset", "settings", "Đưa phím tắt về mặc định", ""]
].map(c => ({ id: c[0], group: c[1], name: c[2], keys: c[3] ? c[3].split(" ") : [], sub: c[4] || "" }));

for (const c of COMMANDS) c.own = c.keys;
let BY_KEY = {}, given = 0;
function setKeys(map) {
    if (map === given) return;
    given = map;
    const mine = map || {};
    BY_KEY = {};
    for (const c of COMMANDS) c.keys = typeof mine[c.id] === "string" ? mine[c.id].split(" ").filter(k => goodKey(k)) : c.own;
    for (const c of COMMANDS) if (typeof mine[c.id] === "string") for (const k of c.keys) BY_KEY[k] = c.id;
    for (const c of COMMANDS) c.keys = c.keys.filter(k => !BY_KEY[k] || BY_KEY[k] === c.id);
    for (const c of COMMANDS) for (const k of c.keys) BY_KEY[k] = c.id;
}
setKeys(null);
function goodKey(k) { return /^(?:ctrl\+(?:alt\+)?(?:shift\+)?\S+|alt\+(?:shift\+)?\S+|(?:shift\+)?f(?:[1-9]|1[0-2]))$/.test(k) && !/^ctrl\+(?:alt\+)?(?:shift\+)?$/.test(k); }
function withKey(map, id, key) { const out = Object.assign({}, map); out[id] = key; return out; }
function ownerOf(key) { return BY_KEY[key] || ""; }
function menu(group) {
    const out = [];
    for (const c of COMMANDS) {
        if (c.group !== group) continue;
        if (!c.sub) { out.push({ id: c.id }); continue; }
        let at = out.find(x => x.sub === c.sub);
        if (!at) { at = { sub: c.sub, items: [] }; out.push(at); }
        at.items.push({ id: c.id });
    }
    return out;
}
const CHOICE = id => ({ id }), GROUP = sub => ({ sub, items: COMMANDS.filter(c => c.sub === sub).map(c => ({ id: c.id })) }), GAP = {};
function tabMenu() {
    return [CHOICE("close"), GROUP("Đóng nhiều tab"), CHOICE("pin"), CHOICE("reopen"), GAP, CHOICE("save"), CHOICE("saveAs"), CHOICE("rename"), CHOICE("trash"), CHOICE("reload"), CHOICE("print"), GAP,
        GROUP("Mở nơi chứa tệp"), CHOICE("openWith"), GROUP("Chép tên tệp"), GAP, CHOICE("lock"), CHOICE("fileLock"), GAP, GROUP("Chuyển tab"), GROUP("Màu tab"), GROUP("Xếp tab theo")];
}
function textMenu() {
    return [CHOICE("cut"), CHOICE("copy"), CHOICE("paste"), CHOICE("all"), GAP, GROUP("Phần đang chọn"), GROUP("Chọn chỗ giống"), GROUP("Chú thích"), { sub: "Đổi chữ", items: COMMANDS.filter(c => c.id.indexOf("case:") === 0).map(c => ({ id: c.id })) }, GAP,
        GROUP("Tô màu chữ"), GROUP("Bỏ tô màu"), GROUP("Chép chữ tô màu"), GAP, GROUP("Sắp xếp"), GROUP("Bỏ dòng"), GROUP("Khoảng trắng"), GAP, CHOICE("hideRows"), CHOICE("fold")];
}
const MOVES = { left: "left", right: "right", up: "up", down: "down", home: "home", end: "end", pageup: "pageUp", pagedown: "pageDown", "ctrl+left": "wordLeft", "ctrl+right": "wordRight", "ctrl+home": "top", "ctrl+end": "bottom" };
const TYPED = { "return": "newline", enter: "newline", "shift+return": "newline", "shift+enter": "newline", backspace: "erase:left", "shift+backspace": "erase:left", "delete": "erase:right", "ctrl+backspace": "erase:wordLeft", "ctrl+delete": "erase:wordRight", tab: "tab", "shift+backtab": "outdent", "ctrl+up": "scroll:-1", "ctrl+down": "scroll:1", escape: "single" };

function combo(name, ctrl, shift, alt) { return (ctrl ? "ctrl+" : "") + (alt ? "alt+" : "") + (shift ? "shift+" : "") + name; }
function forKey(name, ctrl, shift, alt) {
    const c = combo(name, ctrl, shift, alt);
    if (BY_KEY[c]) return BY_KEY[c];
    if (TYPED[c]) return TYPED[c];
    if (alt) return "";
    const move = MOVES[combo(name, ctrl, false, false)];
    return move ? (shift ? "extend:" : "move:") + move : "";
}
const KEYS = { 0x01000000: "escape", 0x01000001: "tab", 0x01000002: "backtab", 0x01000003: "backspace", 0x01000004: "return", 0x01000005: "return", 0x01000006: "insert", 0x01000007: "delete", 0x01000010: "home", 0x01000011: "end", 0x01000012: "left", 0x01000013: "up", 0x01000014: "right", 0x01000015: "down", 0x01000016: "pageup", 0x01000017: "pagedown", 32: "space" };
for (let i = 0; i < 12; i++) KEYS[0x01000030 + i] = "f" + (i + 1);
const BASES = { "?": "/", "{": "[", "}": "]", ")": "0", "+": "=", "_": "-", "|": "\\" };
function nameOfKey(code, shift) {
    const name = KEYS[code] || (code > 32 && code < 127 ? String.fromCharCode(code).toLowerCase() : "");
    return shift && BASES[name] ? BASES[name] : name;
}
function keyName(c) { return c.keys.length ? c.keys[0].split("+").map(p => p === "" ? "+" : p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1)).join("+") : ""; }
const HERE = { undo: 1, redo: 1, cut: 1, copy: 1, paste: 1, all: 1, sameNext: 1, sameAll: 1, caretUp: 1, caretDown: 1, caretEnds: 1, comment: 1, commentBlock: 1, duplicate: 1, dropRows: 1, rowsUp: 1, rowsDown: 1, indent: 1, outdent: 1, bracket: 1, mark: 1, markNext: 1, markPrev: 1, markClear: 1, complete: 1, params: 1, begin: 1, beginColumn: 1, sameUndo: 1, sameSkip: 1, commentOn: 1, commentOff: 1, blockOn: 1, blockOff: 1, rowAbove: 1, rowBelow: 1, pairSelect: 1, markFlip: 1, markCut: 1, markCopy: 1, markPaste: 1, markDrop: 1, markKeep: 1, newsNext: 1, newsPrev: 1, newsClear: 1, hideRows: 1, pickedNext: 1, pickedPrev: 1, pickedHide: 1, fold: 1, foldAll: 1, unfoldAll: 1, json: 1, jsonSmall: 1, xml: 1, newline: 1, tab: 1, single: 1 };
function inView(id) { return HERE[id] === 1 || /^(?:line|case|code|move|extend|erase|scroll|insert|retype|seek|column|wrapRows|pairs|sameNext|sameAll|tint|tintOne|tintOff|tintNext|tintPrev|tintCopy|foldLevel|unfoldLevel):/.test(id); }
function kept(id) { return inView(id) && !/^(?:scroll:|(?:complete|params)$)/.test(id); }
function writes(id) { return /^(?:line|case|code|erase|insert|retype|column|wrapRows|pairs):|^(?:undo|redo|cut|paste|comment|commentOn|commentOff|commentBlock|blockOn|blockOff|duplicate|dropRows|rowsUp|rowsDown|rowAbove|rowBelow|indent|outdent|tab|newline|json|jsonSmall|xml|markCut|markPaste|markDrop|markKeep|pickedHide)$/.test(id); }

function _plain(s) { return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d"); }
function search(items, text) {
    const words = _plain(text).split(/\s+/).filter(x => x);
    if (!words.length) return items;
    const score = i => { const n = _plain(i.name), h = _plain((i.hint || "") + " " + (i.sub || "")); let s = 0; for (const w of words) { const at = n.indexOf(w); if (at < 0 && h.indexOf(w) < 0) return -1; s += at === 0 ? 3 : at > 0 && n[at - 1] === " " ? 2 : 1; } return s; };
    return items.map((i, n) => ({ i, n, s: score(i) })).filter(x => x.s >= 0).sort((a, b) => b.s - a.s || a.n - b.n).map(x => x.i);
}

if (typeof module !== "undefined") module.exports = { GROUPS, COMMANDS, combo, forKey, keyName, inView, kept, writes, search, menu, tabMenu, textMenu, setKeys, goodKey, nameOfKey, withKey, ownerOf };
