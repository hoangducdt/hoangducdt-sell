const GROUPS = { file: "Tệp", edit: "Sửa", lines: "Dòng", find: "Tìm", view: "Xem", text: "Đổi chữ", tools: "Công cụ", go: "Đi tới" };
const COMMANDS = [
    ["new", "file", "Tab mới", "ctrl+n ctrl+t"], ["open", "file", "Mở tệp", "ctrl+o"], ["save", "file", "Lưu", "ctrl+s"], ["saveAs", "file", "Lưu thành", "ctrl+shift+s"], ["saveAll", "file", "Lưu tất cả", "ctrl+alt+s"],
    ["reload", "file", "Nạp lại từ đĩa", ""], ["encoding", "file", "Đổi bảng mã khi lưu", ""], ["readAs", "file", "Đọc lại bằng bảng mã khác", ""], ["eol", "file", "Đổi kiểu xuống dòng", ""], ["hex", "file", "Xem dạng hex", ""],
    ["close", "file", "Đóng tab", "ctrl+w"], ["quit", "file", "Đóng cửa sổ, giữ mọi thứ đang mở", "ctrl+q"],
    ["undo", "edit", "Hoàn tác", "ctrl+z"], ["redo", "edit", "Làm lại", "ctrl+y ctrl+shift+z"], ["cut", "edit", "Cắt", "ctrl+x shift+delete"], ["copy", "edit", "Sao chép", "ctrl+c ctrl+insert"], ["paste", "edit", "Dán", "ctrl+v shift+insert"], ["all", "edit", "Chọn tất cả", "ctrl+a"],
    ["sameNext", "edit", "Chọn thêm chỗ giống tiếp theo", "ctrl+shift+d"], ["sameAll", "edit", "Chọn mọi chỗ giống", "ctrl+shift+l"], ["caretUp", "edit", "Thêm con trỏ ở dòng trên", "alt+shift+up"], ["caretDown", "edit", "Thêm con trỏ ở dòng dưới", "alt+shift+down"], ["caretEnds", "edit", "Đặt con trỏ ở cuối mỗi dòng đã chọn", "alt+shift+i"],
    ["column", "edit", "Chèn chữ hoặc dãy số vào mọi con trỏ", "alt+c"], ["complete", "edit", "Gợi ý từ", "ctrl+space"], ["comment", "edit", "Bật / tắt chú thích dòng", "ctrl+/"], ["commentBlock", "edit", "Bật / tắt chú thích khối", "ctrl+shift+/"],
    ["duplicate", "lines", "Nhân đôi dòng", "ctrl+d"], ["dropRows", "lines", "Xoá dòng", "ctrl+shift+k"], ["rowsUp", "lines", "Đưa dòng lên", "alt+up"], ["rowsDown", "lines", "Đưa dòng xuống", "alt+down"], ["indent", "lines", "Thụt vào", "ctrl+]"], ["outdent", "lines", "Thụt ra", "ctrl+["],
    ["line:join", "lines", "Nối các dòng", "ctrl+j"], ["line:sortUp", "lines", "Sắp xếp A → Z", ""], ["line:sortDown", "lines", "Sắp xếp Z → A", ""], ["line:sortNumber", "lines", "Sắp xếp theo số", ""], ["line:sortLength", "lines", "Sắp xếp theo độ dài", ""], ["line:reverse", "lines", "Đảo thứ tự dòng", ""],
    ["line:unique", "lines", "Bỏ dòng trùng", ""], ["line:dropEmpty", "lines", "Bỏ dòng trống", ""], ["line:trimEnd", "lines", "Xoá khoảng trắng cuối dòng", ""], ["line:trimStart", "lines", "Xoá khoảng trắng đầu dòng", ""], ["line:trimBoth", "lines", "Xoá khoảng trắng hai đầu", ""], ["line:toSpaces", "lines", "Đổi tab thành dấu cách", ""], ["line:toTabs", "lines", "Đổi dấu cách đầu dòng thành tab", ""],
    ["find", "find", "Tìm", "ctrl+f"], ["replace", "find", "Thay thế", "ctrl+h"], ["findNext", "find", "Chỗ khớp sau", "f3"], ["findPrev", "find", "Chỗ khớp trước", "shift+f3"], ["findFiles", "find", "Tìm trong nhiều tệp", "ctrl+shift+f"],
    ["goto", "go", "Đi tới dòng", "ctrl+g"], ["bracket", "go", "Tới dấu ngoặc cùng cặp", "ctrl+b"], ["mark", "go", "Đánh dấu dòng", "ctrl+f2"], ["markNext", "go", "Dấu tiếp theo", "f2"], ["markPrev", "go", "Dấu trước", "shift+f2"], ["markClear", "go", "Bỏ mọi dấu", ""], ["nextTab", "go", "Tab sau", "ctrl+tab ctrl+pagedown"], ["prevTab", "go", "Tab trước", "ctrl+shift+backtab ctrl+pageup"],
    ["palette", "view", "Mọi lệnh", "ctrl+shift+p f1"], ["language", "view", "Ngôn ngữ tô màu", ""], ["wrap", "view", "Tự xuống dòng", "alt+z"], ["hidden", "view", "Hiện ký tự ẩn", ""], ["symbols", "view", "Danh sách hàm", "f12"], ["map", "view", "Bản đồ tài liệu", ""], ["suggest", "view", "Tự gợi ý từ khi gõ mã", ""],
    ["split", "view", "Chia đôi", "ctrl+\\"], ["other", "view", "Mở tab này ở khung bên kia", ""], ["fold", "view", "Gập / mở khối", "ctrl+shift+["], ["foldAll", "view", "Gập mọi khối", "alt+0"], ["unfoldAll", "view", "Mở mọi khối", "alt+shift+0"], ["bigger", "view", "Chữ to hơn", "ctrl+= ctrl++ ctrl+shift+="], ["smaller", "view", "Chữ nhỏ hơn", "ctrl+-"], ["normal", "view", "Cỡ chữ gốc", "ctrl+0"],
    ["case:upper", "text", "CHỮ HOA", "ctrl+shift+u"], ["case:lower", "text", "chữ thường", "ctrl+u"], ["case:title", "text", "Hoa Đầu Mỗi Từ", ""], ["case:sentence", "text", "Hoa đầu câu", ""], ["case:invert", "text", "Đảo hoa thường", ""],
    ["code:base64", "text", "Mã hoá Base64", ""], ["code:unbase64", "text", "Giải mã Base64", ""], ["code:url", "text", "Mã hoá URL", ""], ["code:unurl", "text", "Giải mã URL", ""], ["code:hex", "text", "Đổi sang hex", ""], ["code:unhex", "text", "Đổi từ hex", ""], ["code:html", "text", "Mã hoá ký tự HTML", ""], ["code:unhtml", "text", "Giải mã ký tự HTML", ""],
    ["json", "tools", "Trình bày JSON", "ctrl+alt+j"], ["jsonSmall", "tools", "Thu gọn JSON", ""], ["xml", "tools", "Trình bày XML", "ctrl+alt+x"], ["hash", "tools", "Mã băm MD5 / SHA", ""], ["count", "tools", "Đếm chữ, từ, dòng", ""],
    ["compare", "tools", "So sánh với…", ""], ["compareStop", "tools", "Thôi so sánh", ""], ["diffNext", "tools", "Chỗ khác tiếp theo", "f8"], ["diffPrev", "tools", "Chỗ khác trước", "shift+f8"],
    ["record", "tools", "Ghi macro / dừng ghi", "ctrl+shift+r"], ["play", "tools", "Phát macro", "ctrl+shift+e"], ["playMany", "tools", "Phát macro nhiều lần", ""]
].map(c => ({ id: c[0], group: c[1], name: c[2], keys: c[3] ? c[3].split(" ") : [] }));

const BY_KEY = {};
for (const c of COMMANDS) for (const k of c.keys) BY_KEY[k] = c.id;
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
function keyName(c) { return c.keys.length ? c.keys[0].split("+").map(p => p === "" ? "+" : p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1)).join("+") : ""; }
const HERE = { undo: 1, redo: 1, cut: 1, copy: 1, paste: 1, all: 1, sameNext: 1, sameAll: 1, caretUp: 1, caretDown: 1, caretEnds: 1, comment: 1, commentBlock: 1, duplicate: 1, dropRows: 1, rowsUp: 1, rowsDown: 1, indent: 1, outdent: 1, bracket: 1, mark: 1, markNext: 1, markPrev: 1, markClear: 1, complete: 1, fold: 1, foldAll: 1, unfoldAll: 1, json: 1, jsonSmall: 1, xml: 1, newline: 1, tab: 1, single: 1 };
function inView(id) { return HERE[id] === 1 || /^(?:line|case|code|move|extend|erase|scroll|insert|retype|seek|column):/.test(id); }
function kept(id) { return inView(id) && !/^(?:scroll:|complete$)/.test(id); }

function _plain(s) { return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d"); }
function search(items, text) {
    const words = _plain(text).split(/\s+/).filter(x => x);
    if (!words.length) return items;
    const score = i => { const n = _plain(i.name), h = _plain(i.hint || ""); let s = 0; for (const w of words) { const at = n.indexOf(w); if (at < 0 && h.indexOf(w) < 0) return -1; s += at === 0 ? 3 : at > 0 && n[at - 1] === " " ? 2 : 1; } return s; };
    return items.map((i, n) => ({ i, n, s: score(i) })).filter(x => x.s >= 0).sort((a, b) => b.s - a.s || a.n - b.n).map(x => x.i);
}

if (typeof module !== "undefined") module.exports = { GROUPS, COMMANDS, combo, forKey, keyName, inView, kept, search };
