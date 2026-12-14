// Icon picker (5.86, modules/settings/IconPicker.qml): find a Material Symbols icon without knowing its
// exact name — by part of the name, by Vietnamese or everyday English words (WORDS), and by category.
// The names come from lib/materialicons.js (generated); QML imports both and passes them to index().

function fold(s) {   // the fold of lib/fuzzy.js (a lib file loads no other one both in QML and in node)
    return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}

// folded word or phrase → name parts it stands for (matched like a typed word)
const WORDS = {
    "am luong": ["volume"], "loa": ["volume", "speaker"], "am thanh": ["volume", "music", "audio"], "tat tieng": ["volume_off", "mute"],
    "nhac": ["music", "audio", "album"], "phat": ["play"], "tam dung": ["pause"], "dung": ["stop"], "ghi am": ["mic", "record"],
    "micro": ["mic"], "tai nghe": ["headphones", "headset"], "video": ["videocam", "movie", "video"], "phim": ["movie", "theaters"],
    "pin": ["battery"], "sac": ["charging", "power"], "nguon": ["power"], "tat may": ["power_settings", "power"],
    "khoi dong lai": ["restart", "refresh"], "ngu": ["bedtime", "dark_mode", "sleep"], "khoa": ["lock"], "mo khoa": ["lock_open"],
    "nhiet do": ["thermostat", "thermometer", "device_thermostat", "heat"], "nong": ["heat", "local_fire", "thermostat"], "quat": ["mode_fan", "air"],
    "cpu": ["memory", "developer_board"], "ram": ["memory", "memory_alt"], "bo nho": ["memory", "storage"], "o dia": ["hard_drive", "storage", "save"],
    "disk": ["hard_drive", "storage"], "gpu": ["developer_board", "memory"], "temperature": ["thermostat", "thermometer"], "fan": ["mode_fan"],
    "mang": ["wifi", "lan", "network", "public"], "wifi": ["wifi"], "internet": ["public", "language", "wifi"], "bluetooth": ["bluetooth"],
    "tai xuong": ["download"], "tai len": ["upload"], "dong bo": ["sync", "cloud"], "may chu": ["dns", "storage", "cloud"],
    "cai dat": ["settings", "tune"], "thiet lap": ["settings", "tune"], "gear": ["settings"], "tuy chinh": ["tune", "settings"],
    "thung rac": ["delete"], "xoa": ["delete", "close", "backspace"], "trash": ["delete"], "bin": ["delete"],
    "thu muc": ["folder"], "tep": ["description", "draft", "file"], "tai lieu": ["description", "article", "docs"],
    "nha": ["home", "house"], "tim": ["search", "favorite"], "tim kiem": ["search"], "kinh lup": ["search", "zoom"],
    "sao": ["star"], "yeu thich": ["favorite", "star"], "trai tim": ["favorite"], "heart": ["favorite"],
    "lich": ["calendar", "event", "date_range"], "dong ho": ["schedule", "alarm", "timer", "watch"], "gio": ["schedule", "alarm"],
    "bao thuc": ["alarm"], "hen gio": ["timer"], "clock": ["schedule", "alarm"],
    "thoi tiet": ["sunny", "cloud", "rainy", "partly_cloudy"], "mua": ["rainy", "umbrella", "shopping"], "nang": ["sunny", "light_mode"],
    "may": ["cloud", "computer"], "mat troi": ["sunny", "light_mode"], "mat trang": ["dark_mode", "bedtime"], "tuyet": ["ac_unit", "snowing"],
    "thong bao": ["notifications"], "chuong": ["notifications"], "bell": ["notifications"], "tin nhan": ["chat", "sms", "forum", "mail"],
    "thu": ["mail", "email"], "email": ["mail"], "dien thoai": ["call", "smartphone", "phone"], "goi": ["call"],
    "nguoi": ["person", "account", "group"], "ban be": ["group", "people"], "tai khoan": ["account", "person"], "user": ["person", "account"],
    "may tinh": ["computer", "desktop", "laptop", "calculate"], "laptop": ["laptop"], "man hinh": ["monitor", "desktop", "screen", "tv"],
    "ban phim": ["keyboard"], "chuot": ["mouse"], "may in": ["print"], "camera": ["photo_camera", "videocam"], "anh": ["image", "photo", "wallpaper"],
    "hinh nen": ["wallpaper"], "mau": ["palette", "colorize", "format_color"], "but": ["edit", "brush", "draw"], "sua": ["edit", "build"],
    "cong cu": ["build", "construction", "handyman"], "sua chua": ["build", "construction"], "code": ["code", "terminal", "data_object"],
    "lenh": ["terminal", "code"], "shell": ["terminal"], "console": ["terminal"], "git": ["commit", "merge", "fork"],
    "game": ["sports_esports", "stadia_controller", "joystick"], "tro choi": ["sports_esports", "stadia_controller"],
    "xe": ["directions_car", "car"], "ban do": ["map", "location", "place"], "vi tri": ["location_on", "place", "my_location"],
    "tien": ["payments", "attach_money", "currency", "wallet"], "mua sam": ["shopping"], "gio hang": ["shopping_cart"],
    "bieu do": ["bar_chart", "monitoring", "show_chart", "analytics"], "chart": ["bar_chart", "show_chart"], "cpu usage": ["monitoring", "speed"],
    "toc do": ["speed"], "dong bo hoa": ["sync"], "chia se": ["share"], "lien ket": ["link"], "sao chep": ["content_copy"], "dan": ["content_paste"],
    "bang tam": ["content_paste", "assignment"], "clipboard": ["content_paste"], "dong": ["close"], "them": ["add"], "cong": ["add"],
    "tru": ["remove"], "kiem tra": ["check", "task"], "dau tich": ["check"], "canh bao": ["warning", "error", "report"], "loi": ["error", "bug_report"],
    "thong tin": ["info"], "tro giup": ["help"], "hoi": ["help", "question"], "mat": ["visibility"], "an": ["visibility_off"],
    "khien": ["shield", "security"], "bao mat": ["security", "shield", "lock"], "chia khoa": ["key"], "vpn": ["vpn"],
    "sang": ["light_mode", "brightness"], "toi": ["dark_mode"], "do sang": ["brightness"], "den": ["lightbulb", "light"],
    "cap nhat": ["update", "system_update", "upgrade"], "update": ["update", "system_update", "upgrade"], "goi phan mem": ["package", "inventory"],
    "hop": ["package", "inventory"], "ung dung": ["apps", "widgets"], "cua so": ["window", "tab"], "luoi": ["grid"], "danh sach": ["list"],
    "ngon ngu": ["language", "translate"], "dich": ["translate"], "chu": ["text", "title", "font"], "phong chu": ["font", "text_fields"],
    "ca phe": ["coffee", "local_cafe"], "an uong": ["restaurant", "local_dining"], "suc khoe": ["favorite", "health", "monitor_heart"],
    "tim mach": ["monitor_heart", "cardiology"], "hoc": ["school", "menu_book"], "sach": ["book", "menu_book"], "cong viec": ["work", "task"],
};

// → { names: every name once (sorted), byCat: { key: [names] }, cats: [keys] }
function index(cats, icons) {
    const byCat = {}, all = new Set();
    for (const c of cats) { byCat[c] = String(icons[c] || "").split(" ").filter(Boolean); for (const n of byCat[c]) all.add(n); }
    return { names: [...all].sort(), byCat, cats: cats.slice() };
}

// the name parts one typed word stands for: itself, plus WORDS for a phrase that starts with it
function parts(words, i) {
    // the longest phrase in WORDS starting at word i (up to 3 words)
    for (let n = Math.min(3, words.length - i); n >= 1; n--) {
        const ph = words.slice(i, i + n).join(" ");
        if (WORDS[ph]) return { len: n, alts: [ph.replace(/ /g, "_")].concat(WORDS[ph]) };
    }
    return { len: 1, alts: [words[i]] };
}

// The icons of cat ("all" or a key) matching every word of q (best first); empty q → the whole list.
function search(idx, q, cat) {
    const list = cat === "all" ? idx.names : (idx.byCat[cat] || []);
    const words = fold(q).replace(/[^a-z0-9 ]+/g, " ").trim().split(/\s+/).filter(Boolean);
    if (!words.length) return list.slice();
    const groups = [];
    for (let i = 0; i < words.length;) { const p = parts(words, i); groups.push(p.alts); i += p.len; }
    const scored = [];
    for (const n of list) {
        let total = 0, ok = true;
        for (const alts of groups) {
            let best = -1;
            for (const a of alts) {
                const at = n.indexOf(a);
                if (at < 0) continue;
                const s = n === a ? 0 : at === 0 ? 1 : n[at - 1] === "_" ? 2 : 3;
                if (best < 0 || s < best) best = s;
            }
            if (best < 0) { ok = false; break; }
            total += best;
        }
        if (ok) scored.push([total, n]);
    }
    scored.sort((x, y) => x[0] - y[0] || x[1].length - y[1].length || (x[1] < y[1] ? -1 : 1));
    return scored.map(s => s[1]);
}

function valid(idx, name) { return idx.names.indexOf(name) >= 0; }

if (typeof module !== "undefined") module.exports = { fold, index, search, valid, WORDS };
