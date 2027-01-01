const BANDS = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000];
const GAIN = 20;
const PRESETS = [
    { id: "flat", label: "Phẳng", gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    { id: "bass", label: "Tăng trầm", gains: [8, 7, 5, 2, 0, 0, 0, 0, 0, 0] },
    { id: "treble", label: "Tăng cao", gains: [0, 0, 0, 0, 0, 2, 5, 7, 8, 8] },
    { id: "voice", label: "Rõ lời thoại", gains: [-4, -3, -1, 1, 4, 5, 3, 0, -1, -2] },
    { id: "rock", label: "Rock", gains: [6, 4, -3, -5, -2, 3, 6, 8, 8, 8] },
    { id: "pop", label: "Pop", gains: [-1, 3, 5, 6, 4, 0, -1, -1, -1, -1] },
    { id: "classical", label: "Cổ điển", gains: [0, 0, 0, 0, 0, 0, -4, -4, -4, -6] },
    { id: "night", label: "Nghe đêm", gains: [-8, -5, -2, 0, 2, 2, 0, -2, -3, -4] }
];
const ASPECTS = ["16:9", "4:3", "16:10", "1:1", "5:4", "21:9", "2.35:1", "2.39:1"];
const CROPS = ["16:10", "16:9", "4:3", "1.85:1", "2.21:1", "2.35:1", "2.39:1", "1:1"];
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3, 4];
const CODEPAGES = [["Tự nhận", "auto"], ["UTF-8", "+utf-8"], ["Tiếng Việt cũ (CP1258)", "+cp1258"], ["Tây Âu (CP1252)", "+cp1252"], ["Trung Âu (CP1250)", "+cp1250"], ["Tiếng Nga (CP1251)", "+cp1251"], ["Tiếng Hy Lạp (CP1253)", "+cp1253"], ["Tiếng Thổ Nhĩ Kỳ (CP1254)", "+cp1254"], ["Tiếng Ả Rập (CP1256)", "+cp1256"], ["Tiếng Thái (CP874)", "+cp874"],
    ["Tiếng Trung giản thể (GB18030)", "+gb18030"], ["Tiếng Trung phồn thể (Big5)", "+big5"], ["Tiếng Nhật (Shift-JIS)", "+shift_jis"], ["Tiếng Hàn (CP949)", "+cp949"]];
const FACTS = ["file-format", "file-size", "video-codec", "video-params", "container-fps", "video-bitrate", "hwdec-current", "audio-codec", "audio-params", "audio-bitrate", "metadata", "audio-delay", "sub-delay", "sub-codepage"];
const ASKED = 100;
const WATCHED = ["pause", "idle-active", "eof-reached", "duration", "seekable", "speed", "volume", "mute", "loop-file", "loop-playlist", "playlist", "path", "media-title", "metadata", "track-list", "fullscreen", "stream-record", "core-idle", "video-params", "chapter-list"];

function _ratio(text) { const p = String(text).split(":").map(Number); return p.length === 2 && p[0] > 0 && p[1] > 0 ? p[0] / p[1] : 0; }
function _near(prop, value) { return "math.abs(" + prop + " - " + value + ") < 0.001"; }
function _say(verb, arg) { return "script-message sell " + verb + (arg === undefined ? "" : " " + JSON.stringify(String(arg))); }

function menu(tr, hdr) {
    const item = (label, cmd, when) => ({ label: tr(label), cmd, when: when || "" });
    const group = (label, items) => ({ label: tr(label), items });
    const plain = (label, cmd, when) => ({ label, cmd, when: when || "" });
    return [
        item("Phát", "cycle pause", "hidden=not pause and not idle_active\tdisabled=idle_active"),
        item("Tạm dừng", "cycle pause", "hidden=idle_active or pause"),
        item("Bài trước", "playlist-prev", "disabled=playlist_count < 2"),
        item("Bài sau", "playlist-next", "disabled=playlist_count < 2"),
        null,
        group("Mở", [
            item("Chọn video hoặc nhạc", _say("open")),
            item("Địa chỉ mạng, đĩa, máy trong mạng…", _say("tools", "open")),
            item("Mở địa chỉ trong clipboard", _say("paste")),
            item("Mở thư mục chứa tệp", _say("folder"), "disabled=idle_active"),
            item("Mở bằng ứng dụng khác", _say("with"), "disabled=idle_active")
        ]),
        item("Danh sách phát", "$playlist"),
        item("Sửa danh sách phát…", _say("tools", "queue")),
        item("Dấu trang…", _say("tools", "marks"), "disabled=idle_active"),
        item("Chương", "$chapters"),
        item("Phiên bản và tựa đĩa", "$editions"),
        group("Phát lại", [
            group("Tốc độ", SPEEDS.map(s => plain(s + "×", "set speed " + s, "checked=" + _near("speed", s)))),
            item("Lặp đoạn A–B", "ab-loop", "checked=ab_loop_a ~= \"no\""),
            item("Lặp một bài", "cycle-values loop-file inf no", "checked=loop_file == \"inf\""),
            item("Lặp cả danh sách", "cycle-values loop-playlist inf no", "checked=loop_playlist == \"inf\""),
            item("Xáo trộn danh sách", _say("shuffle"), "disabled=playlist_count < 2"),
            item("Khung sau", "frame-step", "disabled=not p[\"current-tracks/video\"]"),
            item("Khung trước", "frame-back-step", "disabled=not p[\"current-tracks/video\"]"),
            item("Tới thời điểm…", _say("jump"), "disabled=idle_active")
        ]),
        group("Hình ảnh", [
            item("Rãnh hình", "$video-tracks"),
            group("Tỉ lệ khung", [item("Theo tệp", "set video-aspect-override no", "checked=video_aspect_override == -2 or video_aspect_override == \"no\"")]
                .concat(ASPECTS.map(a => plain(a, "set video-aspect-override " + a, "checked=type(video_aspect_override) == \"number\" and " + _near("video_aspect_override", _ratio(a).toFixed(6)))))),
            group("Cắt khung", [item("Không cắt", _say("crop", "")), item("Tự cắt viền đen", _say("crop", "auto"))].concat(CROPS.map(a => plain(a, _say("crop", a))))),
            group("Thu phóng", [
                item("Vừa cửa sổ", "no-osd set video-zoom 0; no-osd set panscan 0; no-osd set video-unscaled no", "checked=video_zoom == 0 and panscan == 0"),
                item("Lấp đầy", "no-osd set video-zoom 0; no-osd cycle-values panscan 1 0", "checked=panscan == 1"),
                item("Đúng cỡ gốc", "no-osd cycle-values video-unscaled yes no", "checked=video_unscaled"),
                item("Phóng to", "add video-zoom 0.1"), item("Thu nhỏ", "add video-zoom -0.1")
            ]),
            group("Xoay và lật", [
                item("Xoay phải 90°", "cycle-values video-rotate 90 180 270 0"),
                item("Xoay trái 90°", "cycle-values video-rotate 270 180 90 0"),
                item("Lật ngang", "vf toggle @lat-ngang:hflip"),
                item("Lật dọc", "vf toggle @lat-doc:vflip")
            ]),
            group("Khử sọc", [["Tắt", "no"], ["Tự động", "auto"], ["Bật", "yes"]].map(d => item(d[0], "set deinterlace " + d[1], "checked=deinterlace == \"" + d[1] + "\" or deinterlace == " + (d[1] === "yes" ? "true" : d[1] === "no" ? "false" : "nil")))),
            group("HDR", [
                item("Tự chọn theo màn hình", "set target-colorspace-hint auto; set tone-mapping auto", "checked=target_colorspace_hint == \"auto\""),
                hdr ? item("Gửi HDR ra màn hình", "set target-colorspace-hint yes", "checked=target_colorspace_hint == \"yes\" or target_colorspace_hint == true")
                    : item("Gửi HDR ra màn hình (niri chưa hỗ trợ)", "ignore", "disabled=true"),
                item("Chuyển HDR về màu thường", "set target-colorspace-hint no; set tone-mapping bt.2446a", "checked=target_colorspace_hint == \"no\" or target_colorspace_hint == false")
            ]),
            item("Khử vệt màu", "cycle deband", "checked=deband"),
            item("Chỉnh màu…", _say("tools", "picture"))
        ]),
        group("Âm thanh", [
            item("Rãnh tiếng", "$audio-tracks"),
            item("Thiết bị phát", "$audio-devices"),
            group("Kênh", [["Tự động", "auto-safe"], ["Stereo", "stereo"], ["Mono", "mono"], ["5.1", "5.1"], ["7.1", "7.1"]].map(c => item(c[0], "set audio-channels " + c[1], "checked=audio_channels == \"" + c[1] + "\""))),
            item("Tăng âm lượng", "add volume 5"), item("Giảm âm lượng", "add volume -5"),
            item("Tắt tiếng", "cycle mute", "checked=mute"),
            item("Truyền thẳng Dolby, DTS", _say("passthrough"), "checked=audio_spdif ~= \"\""),
            item("Tiếng sớm hơn", "add audio-delay -0.05"), item("Tiếng muộn hơn", "add audio-delay 0.05"),
            item("Đặt độ trễ bằng số…", _say("tools", "sync")),
            item("Bộ chỉnh âm…", _say("tools", "sound"))
        ]),
        group("Phụ đề", [
            item("Rãnh phụ đề", "$sub-tracks"),
            item("Phụ đề thứ hai", "$secondary-sub-tracks"),
            item("Hiện phụ đề", "cycle sub-visibility", "checked=sub_visibility"),
            item("Chọn tệp phụ đề…", _say("subs"), "disabled=idle_active"),
            group("Bảng mã chữ", CODEPAGES.map(c => item(c[0], "set sub-codepage " + c[1] + "; sub-reload", "checked=sub_codepage == \"" + c[1] + "\""))),
            item("Đặt độ trễ bằng số…", _say("tools", "sync")),
            item("Phụ đề sớm hơn", "add sub-delay -0.1"), item("Phụ đề muộn hơn", "add sub-delay 0.1"), item("Bỏ lệch phụ đề", "set sub-delay 0"),
            item("Chữ to hơn", "add sub-scale 0.1"), item("Chữ nhỏ hơn", "add sub-scale -0.1"),
            item("Lên cao", "add sub-pos -2"), item("Xuống thấp", "add sub-pos 2"),
            item("Giữ kiểu chữ của tệp", "cycle-values sub-ass-override force scale", "checked=sub_ass_override ~= \"force\"")
        ]),
        group("Đĩa", [
            item("Menu đĩa", "discnav menu"), item("Menu tựa", "discnav title-menu"), item("Menu bật lên", "discnav popup"),
            item("Menu tiếng", "discnav audio-menu"), item("Menu phụ đề", "discnav sub-menu"), item("Menu góc quay", "discnav angle-menu")
        ]),
        null,
        item("Chụp khung hình", "screenshot", "disabled=not p[\"current-tracks/video\"]"),
        item("Chụp không phụ đề", "screenshot video", "disabled=not p[\"current-tracks/video\"]"),
        item("Ghi luồng đang phát", _say("record"), "checked=stream_record ~= \"\"\tdisabled=idle_active"),
        item("Chuyển đổi tệp…", _say("tools", "convert"), "disabled=idle_active"),
        item("Phát lên TV, loa trong mạng…", _say("tools", "cast"), "disabled=idle_active"),
        null,
        item("Thông tin tệp và khung rơi", "script-binding stats/display-page-1-toggle", "disabled=idle_active"),
        item("Luôn nằm trên", "cycle ontop", "checked=ontop"),
        item("Toàn màn hình", "cycle fullscreen", "checked=fullscreen"),
        item("Bỏ vào thùng rác", _say("trash"), "disabled=idle_active"),
        item("Đóng", _say("quit"))
    ];
}
function labels(items) {
    const out = [];
    for (const hdr of [true, false]) menu(s => { out.push(s); return s; }, hdr);
    return Array.from(new Set(out.concat(PRESETS.map(p => p.label), items || [])));
}
function _rows(items, depth) {
    const pad = "\t".repeat(depth);
    return items.map(i => i === null ? "" : i.items ? pad + i.label + "\n" + _rows(i.items, depth + 1) : pad + i.label + "\t" + i.cmd + (i.when ? "\t" + i.when : "")).join("\n");
}
function menuFile(tr, hdr) { return _rows(menu(tr, hdr), 0) + "\n"; }

const KEYS = [
    ["MBTN_LEFT_DBL", "cycle fullscreen"], ["MBTN_RIGHT", "script-binding select/context-menu"], ["MENU", "script-binding select/context-menu"], ["MBTN_BACK", "playlist-prev"], ["MBTN_FORWARD", "playlist-next"],
    ["WHEEL_UP", "add volume 5"], ["WHEEL_DOWN", "add volume -5"], ["WHEEL_LEFT", "seek -5"], ["WHEEL_RIGHT", "seek 5"],
    ["SPACE", "cycle pause"], ["k", "cycle pause"], ["LEFT", "seek -5"], ["RIGHT", "seek 5"], ["Shift+LEFT", "seek -1 exact"], ["Shift+RIGHT", "seek 1 exact"], ["Ctrl+LEFT", "seek -60"], ["Ctrl+RIGHT", "seek 60"],
    ["UP", "add volume 5"], ["DOWN", "add volume -5"], ["m", "cycle mute"], ["f", "cycle fullscreen"], ["F11", "cycle fullscreen"], ["n", "playlist-next"], ["PGDWN", "playlist-next"], ["p", "playlist-prev"], ["PGUP", "playlist-prev"], ["HOME", "seek 0 absolute"],
    ["[", _say("speed", "-1")], ["]", _say("speed", "1")], ["BS", "set speed 1"], ["s", "cycle sub"], ["a", "cycle audio"], ["z", "add sub-delay -0.1"], ["x", "add sub-delay 0.1"], ["Shift+z", "set sub-delay 0"], ["Z", "set sub-delay 0"],
    ["l", "script-binding select/select-playlist"], ["r", _say("loop")], ["t", "script-binding select/context-menu"], ["O", _say("with")], ["o", _say("folder")], ["Ctrl+o", _say("open")], ["Ctrl+n", _say("tools", "open")], ["Ctrl+v", _say("paste")], ["Ctrl+e", _say("tools", "sound")], ["Ctrl+j", _say("jump")], ["Ctrl+b", _say("tools", "marks")], ["Ctrl+l", _say("tools", "queue")], ["Ctrl+i", _say("tools", "info")],
    ["DEL", _say("trash")], [".", "frame-step"], [",", "frame-back-step"], ["b", "ab-loop"], ["c", "screenshot"], ["Shift+c", "screenshot video"], ["C", "screenshot video"], ["d", "cycle deinterlace"], ["w", "cycle-values video-aspect-override 16:9 4:3 2.35:1 no"], ["Ctrl+r", _say("record")],
    ["Alt+PGUP", "add chapter -1"], ["Alt+PGDWN", "add chapter 1"], ["i", "script-binding stats/display-page-1-toggle"],
    ["PLAY", "cycle pause"], ["PAUSE", "cycle pause"], ["PLAYPAUSE", "cycle pause"], ["NEXT", "playlist-next"], ["PREV", "playlist-prev"], ["STOP", "stop"],
    ["q", _say("quit")], ["Ctrl+w", _say("quit")], ["CLOSE_WIN", _say("quit")], ["ESC", _say("escape")]
].concat([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [String(n), "seek " + n * 10 + " absolute-percent"]));
const DISC = [["UP", "up"], ["DOWN", "down"], ["LEFT", "left"], ["RIGHT", "right"], ["ENTER", "select"], ["ESC", "prev"], ["BS", "prev"], ["MOUSE_MOVE", "mouse-move"], ["MBTN_LEFT", "mouse-click"]];
function keysFile() { return KEYS.map(k => k[0] + " " + k[1]).concat(DISC.map(k => k[0] + " {discnav} discnav " + k[1])).join("\n") + "\n"; }

function _opts(o) { return Object.keys(o).map(k => k + "=" + o[k]).join("\n") + "\n"; }
function styleFiles(c) {
    return {
        "script-opts/context_menu.conf": _opts({ font_size: 15, gap: 0.45, padding_x: 14, padding_y: 8, menu_outline_size: 1, menu_outline_color: c.outline, corner_radius: 10, scale_with_window: "no", focused_color: c.onPrimary, focused_back_color: c.primary, disabled_color: c.faint }),
        "script-opts/osc.conf": _opts({ layout: "bottombar", seekbarstyle: "knob", hidetimeout: 2500, windowcontrols: "no", idlescreen: "no", dynamic_margins: "yes", background_color: c.surface, timecode_color: c.text, title_color: c.text, time_pos_color: c.text, buttons_color: c.text, top_buttons_color: c.text, small_buttonsL_color: c.text, small_buttonsR_color: c.text, held_element_color: c.primary }),
        "script-opts/sell_volume.conf": _opts({ surface: c.surface, text: c.text, primary: c.primary, faint: c.faint }),
        "script-opts/console.conf": _opts({ font_size: 18, focused_color: c.onPrimary, focused_back_color: c.primary })
    };
}
function _exact(o) { return Object.keys(o).map(k => k + "=%" + _bytes(String(o[k])) + "%" + o[k]).join("\n") + "\n"; }
function _bytes(v) { return unescape(encodeURIComponent(v)).length; }
function confFile(o) {
    return _exact({
        "osd-font": o.font, "osd-back-color": o.colors.surface, "osd-color": o.colors.text, "osd-font-size": 26, "osd-bar-h": 1.5,
        "slang": o.langs.join(","), "subs-with-matching-audio": "yes", "sub-auto": "fuzzy", "sub-font": o.font,
        "volume-max": 200, "disc-menu": "yes", "hwdec": "auto-safe", "vo": "gpu-next,gpu,", "target-colorspace-hint": "auto", "keep-open": "yes", "idle": "yes", "audio-display": "no",
        "save-position-on-quit": "no", "screenshot-directory": o.pictures, "screenshot-template": "%F %P", "screenshot-format": "png",
        "reset-on-next-file": "video-crop,video-rotate,ab-loop-a,ab-loop-b,sub-delay,audio-delay,stream-record", "input-builtin-bindings": "no", "ytdl": o.ytdl ? "yes" : "no", "autocreate-playlist": "no", "title": "${media-title}", "autofit-larger": "85%x85%"
    });
}
function files(o) {
    return Object.assign({ "mpv.conf": confFile(o), "menu.conf": menuFile(o.tr, o.hdr), "input.conf": keysFile() }, styleFiles(o.colors));
}
const WRITE_SH = 'd=$1; sock=$2; id=$3; lua=$4; shift 4; mkdir -p -- "$d/script-opts" && chmod 700 "$d" || exit 1; while [ $# -gt 1 ]; do printf %s "$2" > "$d/.$$" && mv -f -- "$d/.$$" "$d/$1" || exit 1; shift 2; done';
function startArgv(dir, sock, made, appId, lua) {
    const pairs = [];
    for (const name of Object.keys(made)) pairs.push(name, made[name]);
    return ["sh", "-c", WRITE_SH + '; exec mpv --config-dir="$d" --input-ipc-server="$sock" --wayland-app-id="$id" --x11-name="$id" --script="$lua" --no-terminal', "sh", dir, sock, appId, lua].concat(pairs);
}

function chain(eq) {
    const gains = (eq && eq.gains || []).map(g => Math.max(-GAIN, Math.min(GAIN, Number(g) || 0))), parts = [];
    if (eq && eq.on) {
        if (Number(eq.pre)) parts.push("volume=" + Math.max(-GAIN, Math.min(GAIN, eq.pre)) + "dB");
        BANDS.forEach((f, i) => { if (gains[i]) parts.push("equalizer=f=" + f + ":t=o:w=1:g=" + gains[i]); });
    }
    if (eq && eq.level) parts.push("dynaudnorm=f=250:g=15");
    if (eq && eq.squeeze) parts.push("acompressor=threshold=0.1:ratio=4:attack=20:release=250:makeup=2");
    if (eq && eq.wide) parts.push("extrastereo=m=1.8:c=1");
    if (parts.length) parts.push("alimiter=limit=0.97:level=0");
    return parts.length ? "@sell:lavfi=[" + parts.join(",") + "]" : "";
}
function cropOf(text, w, h) {
    const r = _ratio(text);
    if (!r || !(w > 0) || !(h > 0)) return "";
    const cw = Math.min(w, Math.round(h * r / 2) * 2), ch = Math.min(h, Math.round(w / r / 2) * 2);
    return cw === w && ch === h ? "" : cw + "x" + ch + "+" + Math.round((w - cw) / 2) + "+" + Math.round((h - ch) / 2);
}

function _tag(meta, names) {
    if (!meta || typeof meta !== "object") return "";
    for (const k of Object.keys(meta)) if (names.indexOf(k.toLowerCase()) >= 0 && meta[k]) return String(meta[k]);
    return "";
}
function empty() { return { playing: false, paused: true, idle: true, ended: false, length: 0, seekable: false, rate: 1, volume: 1, muted: false, loop: "none", list: [], index: -1, path: "", title: "", artist: "", album: "", video: false, tracks: [], full: false, recording: "", width: 0, height: 0 }; }
function reduce(s, name, data) {
    const n = Object.assign({}, s), num = Number(data) || 0;
    if (name === "pause") n.paused = data === true;
    else if (name === "idle-active") n.idle = data !== false;
    else if (name === "eof-reached") n.ended = data === true;
    else if (name === "duration") n.length = Math.round(num * 1000);
    else if (name === "seekable") n.seekable = data === true;
    else if (name === "speed") n.rate = num > 0 ? num : 1;
    else if (name === "volume") n.volume = Math.max(0, num / 100);
    else if (name === "mute") n.muted = data === true;
    else if (name === "loop-file") n.loop = data === "inf" || data === true ? "one" : s.loop === "one" ? "none" : s.loop;
    else if (name === "loop-playlist") n.loop = s.loop === "one" ? "one" : data === "inf" || data === true ? "list" : "none";
    else if (name === "playlist") {
        n.list = (Array.isArray(data) ? data : []).map(e => ({ id: Number(e.id) || 0, path: String(e.filename || ""), title: String(e.title || "") }));
        n.index = (Array.isArray(data) ? data : []).findIndex(e => e.current);
    }
    else if (name === "path") n.path = data ? String(data) : "";
    else if (name === "media-title") n.title = data ? String(data) : "";
    else if (name === "metadata") { n.artist = _tag(data, ["artist", "album_artist", "performer", "icy-name"]); n.album = _tag(data, ["album"]); }
    else if (name === "track-list") {
        n.tracks = (Array.isArray(data) ? data : []).map(t => ({ kind: t.type, id: t.id, on: t.selected === true, lang: t.lang || "", title: t.title || "", codec: t.codec || "", still: t.image === true || t.albumart === true, file: t["external-filename"] || "" }));
        n.video = n.tracks.some(t => t.kind === "video" && t.on && !t.still);
    }
    else if (name === "fullscreen") n.full = data === true;
    else if (name === "stream-record") n.recording = data ? String(data) : "";
    else if (name === "video-params") { n.width = data && data.w || 0; n.height = data && data.h || 0; }
    else return s;
    n.playing = !n.idle && !n.paused && !n.ended;
    return n;
}
function hello() { return WATCHED.map((p, i) => JSON.stringify({ command: ["observe_property", i + 1, p] })).join("\n") + "\n"; }
function command(args, id) { return JSON.stringify(id === undefined ? { command: args } : { command: args, request_id: id }) + "\n"; }
function heard(line) {
    let m = null;
    try { m = JSON.parse(line); } catch (e) { return null; }
    if (!m || typeof m !== "object") return null;
    if (m.event === "property-change") return { kind: "change", name: m.name, data: m.data === undefined ? null : m.data };
    if (m.event === "client-message") return Array.isArray(m.args) && m.args[0] === "sell" ? { kind: "ask", verb: String(m.args[1] || ""), arg: String(m.args[2] === undefined ? "" : m.args[2]) } : null;
    if (m.event === "end-file") return { kind: "end", reason: m.reason || "", error: m.file_error || "" };
    if (m.event) return { kind: "event", name: m.event };
    return m.request_id ? { kind: "reply", id: m.request_id, ok: m.error === "success", data: m.data === undefined ? null : m.data } : null;
}

const SCHEMES = /^(https?|rtsps?|rtmps?|rtmpe|rtmpt|mmsh?|mmst|rtp|srt|rist|udp|tcp|ftps?|sftp|davs?|webdavs?|smb|dvd|dvdnav|bd|bluray|cdda):\/\/\S*$/i;
const SHARED = /^(smb|sftp|ftps?|davs?|webdavs?):\/\/[^\s/]+\/[^\x00-\x1f\x7f]*$/i;
const CAMERA = /^(?:v4l2:\/\/|av:\/\/v4l2:)(\/dev\/video\d{1,3})$/;
function address(text) {
    const t = String(text || "").trim(), camera = CAMERA.exec(t);
    if (camera) return "av://v4l2:" + camera[1];
    if (/^www\.\S+$/i.test(t)) return "https://" + t;
    return SCHEMES.test(t) || SHARED.test(t) ? t : "";
}
function given(env) {
    const n = Math.min(1000, parseInt(env("SELL_APP_ARGC") || "0", 10) || 0), out = [];
    for (let i = 0; i < n; i++) { const a = String(env("SELL_APP_ARG" + i) || ""); if (a.charAt(0) === "/" || address(a) === a && a) out.push(a); }
    return out;
}
const CAMERAS_SH = 'for d in /sys/class/video4linux/video*; do [ "$(cat "$d/index" 2>/dev/null)" = 0 ] || continue; printf "/dev/%s\\t%s\\n" "${d##*/}" "$(cat "$d/name" 2>/dev/null)"; done';
function camerasArgv() { return ["sh", "-c", CAMERAS_SH]; }
function cameras(text) { return String(text || "").split("\n").map(l => l.split("\t")).filter(p => address("v4l2://" + p[0])).map(p => ({ address: address("v4l2://" + p[0]), name: p[1] || p[0] })); }

function moveArgs(from, delta, count) {
    const to = from + delta;
    return from < 0 || to < 0 || to >= count || !delta ? null : ["playlist-move", from, delta > 0 ? to + 1 : to];
}
const PLACE = 50;
function shuffled() { return command(["playlist-shuffle"]) + command(["get_property", "playlist-pos"], PLACE); }
function sheet(list) {
    const line = t => String(t || "").replace(/[\r\n]+/g, " ").trim(), rows = (list || []).filter(e => e.path && !/[\r\n]/.test(e.path));
    return "#EXTM3U\n" + rows.map(e => (e.title ? "#EXTINF:-1," + line(e.title) + "\n" : "") + e.path + "\n").join("");
}
function unlisted(list) { return (list || []).filter(e => e.path && /[\r\n]/.test(e.path)).length; }
function delay(text) {
    const t = (String(text || "").trim() || "0").replace(",", ".");
    return /^[+-]?\d{1,7}(\.\d+)?$/.test(t) ? Number(t) / 1000 : null;
}
function learn() { return FACTS.map((p, i) => command(["get_property", p], ASKED + i)).join(""); }
function factOf(id) { return FACTS[id - ASKED] || ""; }
function _rate(v) { return v > 0 ? (v >= 1e6 ? (v / 1e6).toFixed(1) + " Mb/s" : Math.round(v / 1000) + " kb/s") : ""; }
function _size(v) { return v >= 1 << 30 ? (v / (1 << 30)).toFixed(2) + " GiB" : v >= 1 << 20 ? (v / (1 << 20)).toFixed(1) + " MiB" : v > 0 ? Math.ceil(v / 1024) + " KiB" : ""; }
const TAGS = { title: "Tên bài", artist: "Nghệ sĩ", album: "Album", album_artist: "Nghệ sĩ của album", date: "Năm", genre: "Thể loại", track: "Bài số", disc: "Đĩa số", composer: "Nhạc sĩ", comment: "Ghi chú" };
function details(f) {
    const o = f || {}, v = o["video-params"] || {}, a = o["audio-params"] || {}, m = o.metadata || {}, join = l => l.filter(x => x).join(" · ");
    const rows = [["Định dạng tệp", join([o["file-format"], _size(o["file-size"])])],
        ["Hình", join([o["video-codec"], v.w && v.h ? v.w + "×" + v.h : "", o["container-fps"] > 0 ? Math.round(o["container-fps"] * 1000) / 1000 + " fps" : "", _rate(o["video-bitrate"]), v.gamma === "pq" || v.gamma === "hlg" ? "HDR" : "", o["hwdec-current"] && o["hwdec-current"] !== "no" ? o["hwdec-current"] : ""])],
        ["Tiếng", join([o["audio-codec"], a.samplerate ? a.samplerate / 1000 + " kHz" : "", a["hr-channels"] || a.channels || "", _rate(o["audio-bitrate"])])]];
    const low = {};
    for (const k of Object.keys(m)) low[k.toLowerCase()] = String(m[k]);
    for (const k of Object.keys(TAGS)) rows.push([TAGS[k], low[k] || ""]);
    return rows.filter(r => r[1]);
}
function detailNames() { return ["Định dạng tệp", "Hình", "Tiếng"].concat(Object.values(TAGS)); }
function moment(text) {
    const m = /^(?:(?:(\d+):)?([0-5]?\d):)?(\d+(?:[.,]\d+)?)$/.exec(String(text || "").trim());
    if (!m) return -1;
    const s = Number(m[3].replace(",", "."));
    return m[2] !== undefined && s >= 60 ? -1 : (Number(m[1] || 0) * 60 + Number(m[2] || 0)) * 60 + s;
}
function blackEdges(text) { const all = String(text || "").match(/crop=\d+:\d+:\d+:\d+/g); if (!all) return ""; const p = all[all.length - 1].slice(5).split(":"); return p[0] + "x" + p[1] + "+" + p[2] + "+" + p[3]; }
function edgesArgv(path, at) {
    const src = String(path || "");
    const input = src.charAt(0) === "/" ? "file:" + src : src;
    return ["timeout", "20", "ffmpeg", "-hide_banner", "-nostdin", "-ss", String(Math.max(0, Math.round(at))), "-i", input, "-t", "4", "-an", "-sn", "-vf", "cropdetect=limit=24:round=2:skip=0", "-f", "null", "-"];
}

if (typeof module !== "undefined")
    module.exports = { CODEPAGES, FACTS, camerasArgv, cameras, moveArgs, PLACE, shuffled, sheet, unlisted, delay, learn, factOf, details, detailNames, BANDS, GAIN, PRESETS, ASPECTS, CROPS, SPEEDS, KEYS, menu, labels, menuFile, keysFile, styleFiles, confFile, files, startArgv, chain, cropOf, empty, reduce, hello, command, heard, address, given, moment, blackEdges, edgesArgv };
