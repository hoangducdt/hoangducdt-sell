const ACCOUNTS = {
    onedrive: { name: "OneDrive", company: "Microsoft", unit: "sell-onedrive.service", socket: "/hoangducdt/onedrive.sock",
                dir: "OneDrive", cfg: "oneDriveSell",
                installed: '[ -x "$HOME/.local/bin/sell-drive" ] || [ -x "$HOME/.local/bin/sell-onedrive" ] || [ -f "${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/sell-onedrive.service" ] || command -v sell-drive >/dev/null || command -v sell-onedrive >/dev/null' },
    gdrive: { name: "Google Drive", company: "Google", unit: "sell-gdrive.service", socket: "/hoangducdt/gdrive.sock",
              dir: "GoogleDrive", cfg: "googleDriveSell",
              installed: '[ -f "${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/sell-gdrive.service" ]' },
};
function brand(text, account) {
    const a = ACCOUNTS[account];
    return !a || account === "onedrive" ? String(text) : String(text).replace(/OneDrive/g, a.name).replace(/Microsoft/g, a.company);
}
const FIND_BIN = 'b=$(command -v sell-drive || command -v sell-onedrive || { [ -x "$HOME/.local/bin/sell-drive" ] && echo "$HOME/.local/bin/sell-drive"; } || echo "$HOME/.local/bin/sell-onedrive")';
const CLIENT_COPY = FIND_BIN + '; [ -x "$b" ] || exit 127; ' +
    '"$b" --account gdrive client-check "$1" && mkdir -p "$(dirname "$2")" && install -m 600 -- "$1" "$2"';
function clientCopyMessage(code) {
    return code === 127 ? "Chưa cài dịch vụ Google Drive (không tìm thấy sell-onedrive) — cài lại từ mục Google Drive"
        : "Tệp này không phải tệp ứng dụng Google loại “Desktop app”";
}

function quotaTitle(account) {
    return account === "gdrive" ? "Dung lượng tài khoản Google (Drive, Gmail, Ảnh)" : "Dung lượng OneDrive";
}

function disableCommand(unit, account) {
    return ["sh", "-c", FIND_BIN + '\n'
        + 'if [ -x "$b" ]; then "$b" --account "$2" unbackup || { [ "$2" = onedrive ] && "$b" unbackup; } || exit 3; fi\n'
        + 'systemctl --user disable --now "$1"', "sh", String(unit), String(account)];
}

function request(cmd, path, id, seconds, item, by, kbps, value, max) {
    const r = { cmd: String(cmd) };
    if (id !== undefined && id !== null) r.id = id;
    if (path) r.path = String(path);
    if (seconds > 0) r.for = Math.round(seconds);
    if (item) r.item = String(item);
    if (by) r.by = String(by);
    if (kbps > 0) r.kbps = Math.round(kbps);
    if (value > 0) r.value = Number(value);
    if (max > 0) r.max = Math.round(max);
    return JSON.stringify(r) + "\n";
}

function parseLine(line) {
    try {
        const o = JSON.parse(String(line));
        return o && typeof o === "object" ? o : null;
    } catch (e) {
        return null;
    }
}

const STATES = {
    "ok": { icon: "cloud_done", label: "Đã đồng bộ" },
    "syncing": { icon: "cloud_sync", label: "Đang đồng bộ" },
    "offline": { icon: "cloud_off", label: "Ngoại tuyến — tệp có trên máy vẫn dùng được" },
    "need-login": { icon: "account_circle_off", label: "Cần đăng nhập" },
    "disk-full": { icon: "hard_drive", label: "Ổ chứa dữ liệu của ổ đám mây đã đầy — giải phóng chỗ trống hoặc chuyển dữ liệu sang ổ khác trong Cài đặt" },
    "app-revoked": { icon: "key_off", label: "Google không còn nhận ứng dụng đăng nhập của Sell — chọn tệp ứng dụng của riêng bạn ở mục Google Drive trong Cài đặt" },
    "keyring-locked": { icon: "lock", label: "Vòng khoá đang khoá — mở khoá vòng khoá (cần libsecret), tự thử lại" },
    "paused": { icon: "pause_circle", label: "Đã tạm dừng" },
    "error": { icon: "error", label: "Có lỗi, sẽ tự thử lại" },
    "": { icon: "cloud_off", label: "Chưa chạy" },
};
function stateInfo(state) { return STATES[state] || STATES["error"]; }

const DATE_FORMAT = { vi: ["dd/MM", "dd/MM/yyyy"], en: ["M/d", "M/d/yyyy"], zh: ["M月d日", "yyyy年M月d日"] };
function stampFormat(at, now, lang) {
    const t = new Date(at), n = new Date(now);
    if (t.toDateString() === n.toDateString()) return "HH:mm";
    const f = DATE_FORMAT[lang] || DATE_FORMAT.vi;
    return (t.getFullYear() === n.getFullYear() ? f[0] : f[1]) + " HH:mm";
}
function size(n) {
    n = Number(n) || 0;
    const u = ["B", "KiB", "MiB", "GiB", "TiB"];
    let i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i === 0 ? n : n.toFixed(1)) + " " + u[i];
}

function usage(quota) {
    const t = Number(quota && quota.total) || 0, u = Number(quota && quota.used) || 0;
    return { pct: t > 0 ? Math.min(1, u / t) : 0, used: u, total: t };
}

function fromStatus(s) {
    s = s || {};
    const tr = {};
    for (const t of s.transfers || []) if (t && t.path) tr[t.path] = t;
    const q = s.queue || {};
    return {
        state: s.state || "", error: s.error || "", paused: !!s.paused, pausedBy: s.pausedBy || "", pausedUntil: Number(s.pausedUntil) || 0, mount: s.mount || "", owner: shownName(s.owner),
       
        quota: usage(s.quota), lastSync: s.lastSync || "", transfers: tr, failed: s.failed || [],
        deletesHeld: Number(s.deletesHeld) || 0, deletesUpTo: Number(s.deletesUpTo) || 0,
        login: s.login && (s.login.code || s.login.url) ? { url: String(s.login.url || ""), code: String(s.login.code || "") } : null,
        loginResult: s.loginResult || "",
        files: { dir: String((s.files || {}).dir || ""), problem: String((s.files || {}).problem || "") },
        accountChange: fromAccountChange(s.accountChange),
        queued: Math.max(0, Object.keys(q).reduce((a, k) => a + (Number(q[k]) || 0), 0) - Math.min(Number(q.delete) || 0, Number(s.deletesHeld) || 0)), queue: q,
    };
}

const ACCOUNT_UNSENT = "Đã đăng nhập tài khoản khác. %1 thay đổi chưa gửi của tài khoản trước được chép vào %2";
const ACCOUNT_NONE = "Đã đăng nhập tài khoản khác. Tài khoản trước không còn thay đổi chưa gửi";
const ACCOUNT_BACKUP = "Thư mục sao lưu trở về chỗ cũ; tệp của chúng vẫn ở OneDrive của tài khoản trước";
function fromAccountChange(a) {
    if (!a) return null;
    const n = Number(a.count) || 0;
    const lines = [n > 0 ? { text: ACCOUNT_UNSENT, args: [n, String(a.unsent || "")] } : { text: ACCOUNT_NONE, args: [] }];
    if ((a.backups || []).length) lines.push({ text: ACCOUNT_BACKUP, args: [] });
    return { count: n, unsent: String(a.unsent || ""), lines: lines };
}

const COMMAND_MESSAGE = {
    keepDeletes: r => ({ text: "Đã giữ lại %1 mục", args: [Number(r.kept) || 0] }),
    confirmDeletes: r => ({ text: "Đã cho phép xoá %1 mục trên mây", args: [Number(r.confirmed) || 0] }),
    retry: r => ({ text: "Thử lại %1 thao tác", args: [Number(r.retried) || 0] }),
    free: r => (r.kept ? { text: "Đã giải phóng, trừ tệp đang sửa chưa tải lên", args: [] } : { text: "", args: [] }),
};
const MESSAGE_PLACE = { undelete: "deleted", backupStart: "backup", backupStop: "backup", keepDeletes: "deletes",
                        confirmDeletes: "deletes", retry: "failed" };
function messagePlace(cmd) {
    return Object.prototype.hasOwnProperty.call(MESSAGE_PLACE, cmd) ? MESSAGE_PLACE[cmd] : "top";
}
function commandMessage(cmd, result) {
    const f = COMMAND_MESSAGE[cmd];
    return f ? f(result || {}) : { text: "", args: [] };
}

function applyEvent(m, ev) {
    if (!m || !ev || !ev.event) return m;
    const n = Object.assign({}, m);
    switch (ev.event) {
    case "state":
        n.state = ev.state || "";
        n.error = ev.error || "";
        n.paused = n.state === "paused";
        break;
    case "login":
        n.login = null;
        n.loginResult = ev.result || "";
        break;
    case "transfer": {
        const t = Object.assign({}, m.transfers);
        if (Number(ev.done) >= Number(ev.total)) delete t[ev.path];
        else t[ev.path] = { path: ev.path, kind: ev.kind, done: Number(ev.done), total: Number(ev.total) };
        n.transfers = t;
        break;
    }
    default:
        return m;
    }
    return n;
}

const FAILED = {
    upload: "Chưa tải lên được", download: "Chưa tải xuống được", mkdir: "Chưa tạo được thư mục",
    move: "Chưa đổi tên / di chuyển được", delete: "Chưa xoá được",
};
function failedLabel(kind) { return FAILED[kind] || "Chưa đồng bộ được"; }

const LOGIN_RESULT = {
    declined: "Bạn đã không cho phép truy cập OneDrive",
    expired: "Hết thời gian đăng nhập, bấm Đăng nhập để thử lại",
    offline: "Không có mạng, kết nối mạng rồi bấm Đăng nhập lại",
    failed: "Chưa đăng nhập được, thử lại sau",
    scope: "Sell chưa được phép dùng Google Drive: bấm Đăng nhập lại và đánh dấu ô Google Drive",
};
function loginMessage(result) { return LOGIN_RESULT[result] || ""; }
const LOGIN_NOTE = { gdrive: "Google sẽ báo ứng dụng chưa được xác minh: bấm Nâng cao rồi Đi tới Sell để tiếp tục" };
function loginNote(account) { return LOGIN_NOTE[account] || ""; }
const SITE = "https://hoangducdt.github.io/hoangducdt-sell/";
const SITE_DIR = { vi: "vi/", zh: "zh/" };
function privacyUrl(account, lang) { return account === "gdrive" ? SITE + (SITE_DIR[lang] || "") + "privacy.html" : ""; }

function transferBoundary(m, ev) {
    if (!ev || ev.event !== "transfer") return false;
    const known = !!(m && m.transfers && m.transfers[ev.path]);
    return !known || Number(ev.done) >= Number(ev.total);
}

function pendTransfer(pend, ev) { const p = Object.assign({}, pend); p[ev.path] = ev; return p; }
function flushTransfers(m, pend) {
    const evs = Object.keys(pend || {}).map(k => pend[k]);
    return evs.length ? evs.reduce(applyEvent, m) : m;
}

function transferList(m) {
    return Object.keys((m && m.transfers) || {}).sort().map(p => {
        const t = m.transfers[p];
        return { path: p, name: shownName(p.split("/").pop()), kind: t.kind, done: t.done, total: t.total,
                 pct: t.total > 0 ? Math.min(1, t.done / t.total) : 0 };
    });
}

function attention(m) {
    if (!m || !m.state) return false;
    return m.state === "need-login" || m.state === "keyring-locked" || m.state === "app-revoked" || m.state === "disk-full" || m.state === "error" || m.deletesHeld > 0 || (m.failed || []).length > 0
        || Object.keys(m.transfers || {}).length > 0;
}

const AUTO_LABEL = { metered: "Tạm dừng vì mạng tính phí", saver: "Tạm dừng vì đang tiết kiệm pin" };

const BIG = 4 << 20;

const NOT_RUNNING = {
    "not-empty": "Thư mục %1 đang có tệp nên OneDrive không mở ở đó. Chuyển các tệp đi chỗ khác hoặc chọn thư mục trống rồi bấm Thử lại",
    folder: "Không tạo được thư mục %1. Chọn thư mục khác rồi bấm Thử lại",
    inside: "Thư mục %1 nằm trong dữ liệu của một ổ đám mây. Chọn thư mục khác rồi bấm Thử lại",
    mount: "Chưa mở được ổ OneDrive ở %1. Kiểm tra gói fuse3 đã cài rồi bấm Thử lại",
    disk: "Ổ chứa dữ liệu OneDrive chưa được gắn (%1). Gắn lại ổ rồi bấm Thử lại",
    moving: "Đang chuyển dữ liệu OneDrive sang ổ của thư mục mới: %1%. Xong sẽ tự mở",
    other: "OneDrive chưa chạy được. Bấm Thử lại",
    stopped: "Đã bật nhưng chưa chạy. Bấm Thử lại",
    "no-client": "Tệp ứng dụng Google riêng %1 không dùng được (cần loại “Desktop app”). Bấm Chọn tệp để thay, hoặc xoá tệp đó để dùng ứng dụng có sẵn",
};
function notRunningReason(e) {
    if (!e || !e.reason) return null;
    const label = NOT_RUNNING[e.reason] || NOT_RUNNING.other;
    return { label: label, args: label.indexOf("%1") >= 0 ? [String((e.reason === "moving" ? e.detail : e.dir) || "")] : [] };
}

function tray(m, account) {
    const tr = transferList(m);
    const failed = (m.failed || []).length;
    let c;
    if (!m.state && m.startError && m.startError.reason === "moving") c = { icon: "cloud_sync", error: false, label: "Đang chuyển dữ liệu", n: 0 };
    else if (!m.state && notRunningReason(m.startError)) c = { icon: "cloud_off", error: true, label: "OneDrive chưa chạy được", n: 0 };
    else if (m.state === "need-login") c = { icon: "account_circle_off", error: true, label: "Cần đăng nhập", n: 0 };
    else if (m.deletesHeld > 0) c = { icon: "delete_forever", error: true, label: "Xoá hàng loạt đang chờ xác nhận", n: m.deletesHeld };
    else if (m.state === "error") c = { icon: "error", error: true, label: "Có lỗi, sẽ tự thử lại", n: 0 };
    else if (failed > 0 && tr.length === 0) c = { icon: "sync_problem", error: true, label: "Chưa đồng bộ được", n: failed };
    else if (tr.length > 0) c = { icon: "cloud_sync", error: false, label: "Đang truyền", n: Math.max(tr.length, m.queued || 0) };
    else if (m.state === "paused" && AUTO_LABEL[m.autoPaused]) c = { icon: "pause_circle", error: false, label: AUTO_LABEL[m.autoPaused], n: 0 };
    else { const st = stateInfo(m.state); c = { icon: st.icon, error: false, label: st.label, n: 0 }; }
    if (account === "gdrive" && (c.icon === "cloud_done" || c.icon === "cloud_sync")) c.icon = "add_to_drive";
    c.text = c.n > 0 ? String(c.n) : "";
    c.rows = [];
    const q = m.quota || {};
    if (q.total > 0) c.rows.push({ label: "Dung lượng", value: size(q.used) + " / " + size(q.total), progress: q.pct,
                                   level: q.pct > 0.97 ? "high" : q.pct > 0.9 ? "warn" : "ok", upload: false, file: false });
    const b = m.batch || {};
    if (b.total > 1) c.rows.push({ label: "Tiến độ", value: b.done + " / " + b.total, progress: b.done / b.total, level: "ok", upload: false, file: false });
    const SLOTS = 6;
    for (const t of tr.slice(0, SLOTS))
        c.rows.push({ label: t.name, value: (t.kind === "upload" ? "↑ " : "↓ ") + (t.total >= BIG ? size(t.done) + " / " + size(t.total) : size(t.total)), progress: t.pct, level: "ok", upload: t.kind === "upload", file: true });
    for (const f of (m.failed || []).slice(0, Math.max(0, SLOTS - Math.min(tr.length, SLOTS))))
        c.rows.push({ label: shownName(String(f.path || "").split("/").pop()) || (ACCOUNTS[account] || ACCOUNTS.onedrive).name, value: failedLabel(f.kind), progress: -1,
                      level: "high", upload: f.kind === "upload", file: true, failed: true });
    c.slots = b.total > 0 || tr.length > 0 ? SLOTS : c.rows.filter(r => r.file).length;
    return c;
}

const PROC_IDLE = { running: false, next: null };
function procStart(st, cmd) {
    if (st && st.running) return { run: null, st: { running: true, next: cmd } };
    return { run: cmd, st: { running: true, next: null } };
}
function procDone(st) {
    if (st && st.next) return { run: st.next, st: { running: true, next: null } };
    return { run: null, st: PROC_IDLE };
}

function shownName(s) {
    return String(s || "").replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]/g, c => /[\u0000-\u001f\u007f-\u009f]/.test(c) ? "" : "⟨U+" + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0") + "⟩");
}

function fromActivity(r) {
    r = r || {};
    const one = x => {
        const p = String(x.path || "");
        const i = p.lastIndexOf("/");
        return { path: p, name: shownName(p.slice(i + 1)), dir: shownName(p.slice(0, Math.max(i, 0))), kind: String(x.kind || ""), size: Number(x.size) || 0 };
    };
    const pending = (r.pending || []).map(x => Object.assign(one(x), { failed: !!x.failed }));
    const waiting = Math.max(Number(r.waiting) || 0, pending.length);
    return { pending: pending, waiting: waiting, more: waiting - pending.length,
             recent: (r.recent || []).map(x => Object.assign(one(x), { at: Date.parse(x.at) || 0 })) };
}
function fromDeleted(r, mount) {
    const m = String(mount || "").replace(/\/+$/, "");
    return ((r || {}).items || []).map(x => {
        let p = String(x.path || "");
        if (m && p.indexOf(m + "/") === 0) p = p.slice(m.length + 1);
        const i = p.lastIndexOf("/");
        return { item: String(x.item || ""), name: shownName(p.slice(i + 1)), folder: i > 0 ? shownName(p.slice(0, i)) : "", isDir: !!x.dir,
                 size: Number(x.size) || 0, at: Date.parse(x.at) || 0 };
    });
}
function undeleteProblem(err) {
    return /no longer in the (OneDrive )?recycle bin/.test(String(err || "")) ? "Mục này không còn trong thùng rác OneDrive"
                                                                           : "Chưa khôi phục được, thử lại sau";
}

function autoReason(now, opts) {
    now = now || {}; opts = opts || {};
    if (opts.metered && now.metered) return "metered";
    if (opts.saver && now.saver && now.onBattery) return "saver";
    return "";
}
const AUTO_START = { auto: false, waived: "", sent: false };
function autoStep(st, reason, paused, pausedBy) {
    st = st || AUTO_START;
    if (paused && pausedBy === "auto" && !st.auto) st = { auto: true, waived: "", sent: false };
    if (st.sent && paused) st = { auto: true, waived: "", sent: false };
    if (!reason) return { act: st.auto && (paused || st.sent) ? "resume" : "", st: AUTO_START };
    if (st.sent) return { act: "", st: st };
    if (st.auto && !paused) return { act: "", st: { auto: false, waived: reason, sent: false } };
    if (st.auto || paused || st.waived === reason) return { act: "", st: st };
    return { act: "pause", st: { auto: true, waived: "", sent: true } };
}

function autoOnConnect() { return AUTO_START; }

const BACKUP_LABEL = { DESKTOP: "Màn hình nền", DOCUMENTS: "Tài liệu", PICTURES: "Thư mục Ảnh" };
const BACKUP_PROBLEM = {
    "holds-drive": "Không sao lưu được: thư mục này chứa thư mục OneDrive",
    "other-drive": "Không sao lưu được: thư mục này đang được sao lưu ở ổ đám mây khác",
    "inside-drive": "Không cần sao lưu: thư mục này đã nằm trong OneDrive",
    "holds-home": "Không sao lưu được: thư mục này chứa cả thư mục nhà",
    "no-tool": "Không sao lưu được: máy thiếu gói xdg-user-dirs"
};
function backupLine(b) {
    if (b.moving) return { text: "Đang chuyển %1 / %2 tệp", args: [b.moving.done, b.moving.total] };
    if (b.failed) return { text: "Chưa chuyển xong — bật lại để chuyển tiếp", args: [] };
    if (b.on && b.left > 0) return { text: "Đã sao lưu vào %1 · %2 tệp có tên OneDrive không nhận vẫn ở %3", args: [b.target, b.left, b.local] };
    if (b.on) return { text: "Đã sao lưu vào %1", args: [b.target] };
    if (b.problem) return { text: b.problem, args: [] };
    return b.local ? { text: "%1 · bật để chuyển vào OneDrive", args: [b.local] } : { text: "Bật để chuyển vào OneDrive", args: [] };
}
function backupToggle(b, on) { return !on ? "stop" : (b && b.failed) ? "start" : "ask"; }
function backupStats(text) {
    const p = String(text ?? "").trim().split(/\s+/).map(Number);
    return p.length >= 2 && p.slice(0, 2).every(n => Number.isFinite(n) && n >= 0) ? { files: p[0], bytes: p[1] } : null;
}
function backupCountCommand(dir) {
    return ["sh", "-c", 'printf "%s\\n" "$1"; n=$(find "$1" -type f -printf . 2>/dev/null) || exit 1; ' +
            'b=$(du -sb -- "$1" 2>/dev/null) || exit 1; printf "%s %s\\n" "${#n}" "${b%%[[:space:]]*}"', "sh", String(dir)];
}
function backupCountOf(text, dir) {
    const t = String(text ?? ""), i = t.indexOf("\n");
    if (i < 0 || t.slice(0, i) !== String(dir)) return null;
    return backupStats(t.slice(i + 1)) || { failed: true };
}
function fromBackup(r) {
    return ((r || {}).folders || []).map(x => {
        const mv = x.moving || null;
        return { key: String(x.key || ""), label: BACKUP_LABEL[x.key] || String(x.key || ""), local: String(x.local || ""),
                 target: String(x.target || ""), on: !!x.on, failed: !!(mv && mv.error),
                 problem: BACKUP_PROBLEM[x.problem] || "", left: Number(x.left) || 0,
                 moving: mv && !mv.error ? { done: Number(mv.done) || 0, total: Number(mv.total) || 0 } : null };
    });
}

const KIND_LABEL = { upload: "Tải lên", download: "Tải xuống", mkdir: "Tạo thư mục", move: "Đổi tên / di chuyển", delete: "Xoá" };

function batch(prev, queued) {
    const q = Math.max(0, Number(queued) || 0);
    if (q === 0) return { total: 0, done: 0 };
    if (!prev || !(prev.total > 0)) return { total: q, done: 0 };
    const done = Math.max(prev.done, prev.total - q);
    return { total: Math.max(prev.total, done + q), done: done };
}

const DIR_UNCHECKED = "Không kiểm tra được thư mục này, chọn thư mục khác";
const ACCOUNTS_ORDER = ["onedrive", "gdrive"];
function reinstallTargets(pending) {
    const t = ACCOUNTS_ORDER.filter(a => pending && pending[a] !== null && pending[a] !== undefined);
    return t.length ? t : ["onedrive"];
}
function reinstallCommand(script, account, unit, pendingFile, dir) {
    return ["sh", "-c", 'bash "$1" >/dev/null 2>&1 || exit 1; ' +
            FIND_BIN + '; ' +
            'if [ -n "$5" ]; then "$b" --account "$2" folder "$5" || exit 2; fi; ' +
            'systemctl --user enable --now "$3" || exit 3; rm -f -- "$4"',
            "sh", String(script), String(account), String(unit), String(pendingFile), String(dir || "")];
}
function saveQueue() {
    const waiting = [];
    let busy = false;
    return {
        submit(job) { if (busy) { waiting.push(job); return; } busy = true; job(); },
        done(ok) {
            busy = false;
            if (!ok) { waiting.length = 0; return; }
            const next = waiting.shift();
            if (next) { busy = true; next(); }
        },
    };
}
function dirCheckCommand(dir) {
    return ["sh", "-c", 'if [ ! -e "$1" ]; then a=$(dirname -- "$1"); while [ ! -e "$a" ]; do a=$(dirname -- "$a"); done; ' +
            '[ -x "$a" ] || exit 1; echo -1; else ' +
            '[ -d "$1" ] || exit 1; n=$(find "$1" -mindepth 1 -maxdepth 1 -print -quit) || exit 1; ' +
            'if [ -n "$n" ]; then echo 1; else echo 0; fi; fi; r=$(realpath -m -- "$1" 2>/dev/null) || r=""; echo "$r"; ' +
            'for p in "$1" "$r"; do [ -n "$p" ] || continue; a=$p; while :; do ' +
            'if [ -f "$a/.sell-place" ] && [ ! -L "$a/.sell-place" ]; then echo "$a"; exit 0; fi; ' +
            '[ "$a" = / ] || [ "$a" = . ] && break; a=$(dirname -- "$a"); done; done; echo', "sh", String(dir)];
}
function dirCheckOf(text) {
    const l = String(text || "").split("\n");
    const n = parseInt((l[0] || "").trim(), 10);
    return isNaN(n) ? null : { entries: n, real: (l[1] || "").trim(), inside: (l[2] || "").trim() };
}
function cleanPath(p) {
    const out = [];
    for (const n of String(p || "").split("/")) {
        if (n === "..") out.pop();
        else if (n && n !== ".") out.push(n);
    }
    return "/" + out.join("/");
}
function besideData(mount) {
    const m = cleanPath(mount), i = m.lastIndexOf("/");
    return m.slice(0, i) + "/." + m.slice(i + 1) + "-data";
}
function mountDirProblem(dir, mount, entries, other, opt) {
    if (!dir || String(dir)[0] !== "/") return "Chọn một thư mục";
    const d = cleanPath(dir);
    if (d === "/") return "Chọn một thư mục";
    mount = mount ? cleanPath(mount) : "";
    other = other ? cleanPath(other) : "";
    const names = [d];
    if (opt && opt.real && String(opt.real)[0] === "/" && cleanPath(opt.real) !== d) names.push(cleanPath(opt.real));
    const around = (a, b) => underMount(a, b) || underMount(b, a);
    if (mount && (underMount(d, mount) || underMount(mount, d)) && d !== String(mount).replace(/\/+$/, ""))
        return "Không chọn được thư mục bên trong hoặc chứa thư mục OneDrive hiện tại";
    if (other && names.some(n => around(n, other) || around(n, besideData(other))))
        return "Không chọn được thư mục bên trong hoặc chứa ổ đám mây khác";
    if (opt && opt.inside) return "Không chọn được thư mục nằm trong dữ liệu của một ổ đám mây";
    const stores = ((opt && opt.stores) || []).filter(s => s && String(s)[0] === "/").map(cleanPath);
    if (names.some(n => stores.some(s => around(n, s))))
        return "Không chọn được thư mục nằm trong hoặc chứa dữ liệu của ổ đám mây khác";
    if (entries > 0 && d !== String(mount || "").replace(/\/+$/, "")) return "Thư mục này đang có tệp — chọn một thư mục trống";
    return "";
}

const FILES_HERE = "Nơi các tệp OneDrive hiện ra; dữ liệu đã tải nằm cùng ổ với thư mục này. Chọn một thư mục trống";
const FILES_SPACE = "Dữ liệu đã tải vẫn ở %1 vì ổ của thư mục này không đủ chỗ trống";
const FILES_OTHER = "Dữ liệu đã tải vẫn ở %1 vì không lưu được vào ổ của thư mục này";
function filesLine(files) {
    if (!files || !files.problem) return { text: FILES_HERE, args: [] };
    return { text: files.problem === "space" ? FILES_SPACE : FILES_OTHER, args: [files.dir] };
}

const NOTICES = {
    deletes: { title: "Xoá %1 mục?", body: "Nhiều mục trong OneDrive bị xoá cùng lúc. Xoá cả trên mây, hay giữ lại (các mục hiện lại)?", urgency: "critical", icon: "dialog-warning",
               actions: [{ key: "delete", label: "Xoá trên OneDrive" }, { key: "keep", label: "Giữ lại" }] },
    conflict: { title: "OneDrive: tệp bị sửa ở cả hai nơi", body: "Đã giữ cả hai bản của %1 tệp: bản của máy này mang thêm tên máy", urgency: "normal", icon: "dialog-information" },
    failed: { title: "OneDrive chưa đồng bộ được %1 tệp", body: "Sẽ tự thử lại; xem chi tiết trên khay hệ thống", urgency: "normal", icon: "dialog-warning" },
    full: { title: "OneDrive sắp đầy", body: "Đã dùng %1% dung lượng — tệp mới có thể không tải lên được", urgency: "critical", icon: "drive-harddisk" },
    firstLogin: { title: "Đăng nhập OneDrive", body: "OneDrive đã cài xong; đăng nhập ở Cài đặt → Ngày giờ & khởi động → Ổ mạng & đám mây để bắt đầu đồng bộ", urgency: "normal", icon: "dialog-password" },
    login: { title: "Cần đăng nhập lại OneDrive", body: "Tệp đã có trên máy vẫn mở được; đăng nhập trong Cài đặt để đồng bộ tiếp", urgency: "normal", icon: "dialog-password" },
};
function noticeAction(out) {
    return { delete: "confirmDeletes", keep: "keepDeletes" }[String(out || "").trim()] || "";
}
function notices(before, after, ev, once) {
    const out = [];
    const say = (key, arg) => out.push(Object.assign({ key: key, arg: arg }, NOTICES[key]));
    if (once && !once.loginTold && after && after.state === "need-login" && (!before || !before.state)) say("firstLogin", 0);
    if (ev && (ev.event === "sent" || ev.event === "synced")) {
        const c = Number((ev.stats || {}).Conflicts) || 0;
        if (c > 0) say("conflict", c);
    }
    if (!before || !after || !before.state) return out;
    if (after.deletesHeld > (before.deletesHeld || 0)) say("deletes", after.deletesHeld);
    const fa = (after.failed || []).length;
    if (fa > 0 && (before.failed || []).length === 0) say("failed", fa);
    const pa = (after.quota || {}).pct || 0, pb = (before.quota || {}).pct || 0;
    if (pa >= 0.95 && pb < 0.95 && pb > 0) say("full", Math.round(pa * 100));
    if (after.state === "need-login" && before.state !== "need-login") say("login", 0);
    return out;
}

const SPEED_MB = [0, 1, 5, 10, 50];

const PAUSE_HOURS = [2, 8, 24];

function trayActions(running, model) {
    const m = model || {};
    if (!running || !m.state) return [{ id: "settings", icon: "settings", label: "Mở cài đặt" }];
    if (!signedIn(running, m.state)) return [{ id: "login", icon: "login", label: "Đăng nhập" }];
    const a = [];
    if (m.deletesHeld > 0)
        a.push({ id: "confirmDeletes", icon: "delete_forever", label: "Xoá trên OneDrive", brand: true },
               { id: "keepDeletes", icon: "restore", label: "Giữ lại" });
    a.push({ id: "open", icon: "folder_open", label: "Mở thư mục" });
    if (m.paused) a.push({ id: "resume", icon: "play_arrow", label: "Tiếp tục" });
    else {
        a.push((m.failed || []).length ? { id: "retry", icon: "replay", label: "Thử lại ngay" }
                                       : { id: "sync", icon: "sync", label: "Đồng bộ ngay" });
        for (const h of PAUSE_HOURS) a.push({ id: "pause" + h, hours: h, icon: "pause", label: "Tạm dừng %1 giờ" });
    }
    return a;
}

function pauseChanged(m, ev) {
    return !!(m && ev && ev.event === "state" && (ev.state === "paused") !== !!m.paused);
}

function underMount(path, mount) {
    if (!path || !mount) return false;
    const m = String(mount).replace(/\/+$/, "");
    return String(path) === m || String(path).startsWith(m + "/");
}

function keepDeletedDays(o) {
    const d = o && o.keepDeletedDays;
    return typeof d === "number" && d > 0 ? d : 7;
}

function buildCheck(out) {
    const s = String(out || "").trim();
    return s === "ok" || s === "stale" || s === "missing" ? s : "";
}

function signedIn(running, state) {
    return !!running && !!state && state !== "need-login";
}

const LIVE_OPTIONS = { uploadKBps: "upload", downloadKBps: "download", cacheLimitGB: "cacheGB", keepDeletedDays: "keepDays" };
function liveArgs(key, value) {
    if (!Object.prototype.hasOwnProperty.call(LIVE_OPTIONS, key)) return null;
    const item = LIVE_OPTIONS[key], n = Number(value) || 0;
    return item === "upload" || item === "download" ? { item, kbps: n, value: 0 } : { item, kbps: 0, value: n };
}

const CACHE_GB = [5, 10, 20, 50, 100];
const KEEP_DAYS = [1, 3, 7, 30];
function cacheLimitGB(o) {
    const g = o && o.cacheLimitGB;
    return typeof g === "number" && g > 0 ? g : 20;
}

function activityLine(model, activity) {
    const n = Number(model && model.queued) || 0;
    return n > 0 ? { text: "%1 thao tác đang chờ", args: [n] } : { text: "Không có gì đang chờ", args: [] };
}

const WATCH = ["activity", "deleted", "backup"];
function sockProbeCommand(sock) { return ["sh", "-c", '[ -S "$1" ] && stat -L -c %i:%Y -- "$1"', "sh", sock]; }
function sockProbeOf(out, refused) {
    const id = String(out || "").trim();
    return { connect: id !== "" && id !== String(refused || ""), id };
}
function pollMs(connected, service, missed) {
    if (connected) return 15000;
    const m = Number(missed) || 0;
    return service === "disabled" || m >= 6 ? 60000 : m >= 3 ? 15000 : 5000;
}
function watchMax(cmd, all) { return cmd === "activity" ? (all ? 500 : 10) : 0; }

const MESSAGE_MS = 6000;

function mergeOption(text, key, value) {
    let o;
    try { o = JSON.parse(String(text ?? "").trim() || "{}"); } catch (e) { return null; }
    if (!o || typeof o !== "object" || Array.isArray(o)) return null;
    o[key] = value;
    return JSON.stringify(o, null, 2) + "\n";
}

if (typeof module !== "undefined") module.exports = { privacyUrl, sockProbeCommand, sockProbeOf, saveQueue, dirCheckOf, clientCopyMessage, quotaTitle, disableCommand, pendTransfer, flushTransfers, backupToggle, backupStats, backupCountCommand, backupCountOf, mergeOption, pollMs, watchMax, liveArgs, CACHE_GB, KEEP_DAYS, cacheLimitGB, activityLine, stampFormat, backupLine, messagePlace, MESSAGE_MS, WATCH, LIVE_OPTIONS, signedIn, loginNote, buildCheck, keepDeletedDays, DIR_UNCHECKED, dirCheckCommand, reinstallTargets, reinstallCommand, PROC_IDLE, procStart, procDone, shownName, commandMessage, autoOnConnect, ACCOUNTS, brand, CLIENT_COPY, NOT_RUNNING, notRunningReason, fromAccountChange, ACCOUNT_UNSENT, ACCOUNT_NONE, ACCOUNT_BACKUP, request, parseLine, STATES, stateInfo, size, usage, fromStatus, applyEvent, transferBoundary, failedLabel, loginMessage, transferList, attention, tray, underMount, mountDirProblem, cleanPath, besideData, filesLine, trayActions, FILES_HERE, FILES_SPACE, FILES_OTHER, PAUSE_HOURS, pauseChanged, SPEED_MB, NOTICES, notices, batch, BIG, fromActivity, KIND_LABEL, noticeAction, fromDeleted, undeleteProblem, autoReason, AUTO_START, autoStep, AUTO_LABEL, BACKUP_LABEL, BACKUP_PROBLEM, fromBackup };
