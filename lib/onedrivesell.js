// 6.159.8.1: Sell's own OneDrive (the daemon `sell-onedrive mount`, docs/6.159-onedrive-daemon.md) in the
// shell: the control socket's JSON lines (protocol: docs/6.159.7-onedrive-ipc.md) turned into what the
// Settings section and the bar chip show. services/CloudDrive.qml (OneDriveSell, GoogleDriveSell).

// the two drives of the daemon (`sell-onedrive --account …`), each its own service, socket (under
// $XDG_RUNTIME_DIR), settings file (<account>.json), folder and shell settings (cfg)
// installed (sh -c): the binary where the build puts it, the user service, or on PATH — not PATH alone (a
// session started without ~/.local/bin in it hid OneDrive — audit 6.159.10 R3-4); Google Drive: its service
// (a binary from before it has none)
const ACCOUNTS = {
    onedrive: { name: "OneDrive", company: "Microsoft", unit: "sell-onedrive.service", socket: "/hoangducdt/onedrive.sock",
                dir: "OneDrive", cfg: "oneDriveSell",
                installed: '[ -x "$HOME/.local/bin/sell-onedrive" ] || [ -f "${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/sell-onedrive.service" ] || command -v sell-onedrive >/dev/null' },
    gdrive: { name: "Google Drive", company: "Google", unit: "sell-gdrive.service", socket: "/hoangducdt/gdrive.sock",
              dir: "GoogleDrive", cfg: "googleDriveSell",
              installed: '[ -f "${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/sell-gdrive.service" ]' },
};
// the texts here and in the QML are written for OneDrive; the same for another drive, its names put in
// (lib/i18n.js tr finds the translation of one written so)
function brand(text, account) {
    const a = ACCOUNTS[account];
    return !a || account === "onedrive" ? String(text) : String(text).replace(/OneDrive/g, a.name).replace(/Microsoft/g, a.company);
}
// Google's application file, checked (a "Desktop app" one) and copied for this user only: $1 → $2
// (read as the daemon reads it — two strings found in it were not a whole file: audit 6.160.8 R1-21)
// (the daemon found as every other command finds it — a session without ~/.local/bin on its PATH: audit 6.160.8
// R3c-H1; none at all: 127, said as such, not as a wrong file)
const CLIENT_COPY = 'b=$(command -v sell-onedrive || echo "$HOME/.local/bin/sell-onedrive"); [ -x "$b" ] || exit 127; ' +
    '"$b" --account gdrive client-check "$1" && mkdir -p "$(dirname "$2")" && install -m 600 -- "$1" "$2"';
function clientCopyMessage(code) {
    return code === 127 ? "Chưa cài dịch vụ Google Drive (không tìm thấy sell-onedrive) — cài lại từ mục Google Drive"
        : "Tệp này không phải tệp ứng dụng Google loại “Desktop app”";
}

// the drive's space: Google's is the account's — Drive, Gmail and Photos count against one limit (R4-F9)
function quotaTitle(account) {
    return account === "gdrive" ? "Dung lượng tài khoản Google (Drive, Gmail, Ảnh)" : "Dung lượng OneDrive";
}

// turning a drive off: the folders backed up into it point back first (else they point into a folder no longer
// the drive — audit 6.159.10 R3-3). A binary of before accounts takes `unbackup` alone (OneDrive's); not given
// back at all: not turned off, the command fails and that is said (audit 6.160.8 R3-M3)
function disableCommand(unit, account) {
    return ["sh", "-c", 'b=$(command -v sell-onedrive || echo "$HOME/.local/bin/sell-onedrive")\n'
        + 'if [ -x "$b" ]; then "$b" --account "$2" unbackup || { [ "$2" = onedrive ] && "$b" unbackup; } || exit 3; fi\n'
        + 'systemctl --user disable --now "$1"', "sh", String(unit), String(account)];
}

// one request line
// (seconds: a pause for a while — it takes up again by itself)
function request(cmd, path, id, seconds, item, by, kbps, value, max) {
    const r = { cmd: String(cmd) };
    if (id !== undefined && id !== null) r.id = id;
    if (path) r.path = String(path);
    if (seconds > 0) r.for = Math.round(seconds);
    if (item) r.item = String(item);   // undelete: "drive/id" from the deleted list
    if (by) r.by = String(by);         // pause: "auto" (the auto-pause), told back as pausedBy
    if (kbps > 0) r.kbps = Math.round(kbps); // limit: KB/s for item upload / download (none: 0, left out)
    if (value > 0) r.value = Number(value);  // limit: GB for item cacheGB, days for keepDays
    if (max > 0) r.max = Math.round(max);    // activity: the most waiting operations listed (watchMax)
    return JSON.stringify(r) + "\n";
}

// a line from the socket → object, or null
function parseLine(line) {
    try {
        const o = JSON.parse(String(line));
        return o && typeof o === "object" ? o : null;
    } catch (e) {
        return null;
    }
}

// the daemon's states → icon + label (Vietnamese source string, for I18n.tr)
const STATES = {
    "ok": { icon: "cloud_done", label: "Đã đồng bộ" },
    "syncing": { icon: "cloud_sync", label: "Đang đồng bộ" },
    "offline": { icon: "cloud_off", label: "Ngoại tuyến — tệp có trên máy vẫn dùng được" },
    "need-login": { icon: "account_circle_off", label: "Cần đăng nhập" },
    // the login is in a keyring that cannot be read now (locked, libsecret gone): tried again by itself (R4-F3)
    // the application signing in withdrawn by the provider (Google: the project's): one's own is the way (R2-02)
    "disk-full": { icon: "hard_drive", label: "Ổ chứa dữ liệu của ổ đám mây đã đầy — giải phóng chỗ trống hoặc chuyển dữ liệu sang ổ khác trong Cài đặt" },
    "app-revoked": { icon: "key_off", label: "Google không còn nhận ứng dụng đăng nhập của Sell — chọn tệp ứng dụng của riêng bạn ở mục Google Drive trong Cài đặt" },
    "keyring-locked": { icon: "lock", label: "Vòng khoá đang khoá — mở khoá vòng khoá (cần libsecret), tự thử lại" },
    "paused": { icon: "pause_circle", label: "Đã tạm dừng" },
    "error": { icon: "error", label: "Có lỗi, sẽ tự thử lại" },
    "": { icon: "cloud_off", label: "Chưa chạy" },
};
function stateInfo(state) { return STATES[state] || STATES["error"]; }

// bytes → "1.5 GiB"
// the Qt date format of a moment in a list: the time today; another day the date as the language writes it
// (digits: dd/MM in every language, and yesterday's "08:05" read as today's — audit 6.159.10 UX-15)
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

// quota → { pct 0..1, used, total } (pct 0 when unknown)
function usage(quota) {
    const t = Number(quota && quota.total) || 0, u = Number(quota && quota.used) || 0;
    return { pct: t > 0 ? Math.min(1, u / t) : 0, used: u, total: t };
}

// a fresh model from a status result
function fromStatus(s) {
    s = s || {};
    const tr = {};
    for (const t of s.transfers || []) if (t && t.path) tr[t.path] = t;
    const q = s.queue || {};
    return {
        state: s.state || "", error: s.error || "", paused: !!s.paused, pausedBy: s.pausedBy || "", pausedUntil: Number(s.pausedUntil) || 0, mount: s.mount || "", owner: shownName(s.owner), // (someone's name: R1-15)
       
        quota: usage(s.quota), lastSync: s.lastSync || "", transfers: tr, failed: s.failed || [],
        deletesHeld: Number(s.deletesHeld) || 0, deletesUpTo: Number(s.deletesUpTo) || 0,
        login: s.login && (s.login.code || s.login.url) ? { url: String(s.login.url || ""), code: String(s.login.code || "") } : null,
        loginResult: s.loginResult || "",
        files: { dir: String((s.files || {}).dir || ""), problem: String((s.files || {}).problem || "") },
        accountChange: fromAccountChange(s.accountChange),
        // (a mass deletion held back waits for the user, not for its turn: not counted — audit 6.159.10 UX-19)
        queued: Math.max(0, Object.keys(q).reduce((a, k) => a + (Number(q[k]) || 0), 0) - Math.min(Number(q.delete) || 0, Number(s.deletesHeld) || 0)), queue: q,
    };
}

// signed in with another account (audit 6.159.10 F-R2-04): what the daemon did, until seen — the texts
// to show (I18n keys; %1 / %2 filled with args)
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

// what a command's reply means, in words (Vietnamese source + args for I18n.tr): chosen by the command
// (audit 6.159.10 UX-4: "kept" of keepDeletes read as free's "kept" — Settings said "Freed…" after Keep)
const COMMAND_MESSAGE = {
    keepDeletes: r => ({ text: "Đã giữ lại %1 mục", args: [Number(r.kept) || 0] }),
    confirmDeletes: r => ({ text: "Đã cho phép xoá %1 mục trên mây", args: [Number(r.confirmed) || 0] }),
    retry: r => ({ text: "Thử lại %1 thao tác", args: [Number(r.retried) || 0] }),
    free: r => (r.kept ? { text: "Đã giải phóng, trừ tệp đang sửa chưa tải lên", args: [] } : { text: "", args: [] }),
};
// where Settings shows a command's answer: next to what was pressed (UX-11: one place for all, out of sight)
const MESSAGE_PLACE = { undelete: "deleted", backupStart: "backup", backupStop: "backup", keepDeletes: "deletes",
                        confirmDeletes: "deletes", retry: "failed" };
function messagePlace(cmd) {
    return Object.prototype.hasOwnProperty.call(MESSAGE_PLACE, cmd) ? MESSAGE_PLACE[cmd] : "top";
}
function commandMessage(cmd, result) {
    const f = COMMAND_MESSAGE[cmd];
    return f ? f(result || {}) : { text: "", args: [] };
}

// an event applied to a model (a new model: QML sees the change)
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

// what a failed operation could not do, in plain words (Vietnamese source string, for I18n.tr)
const FAILED = {
    upload: "Chưa tải lên được", download: "Chưa tải xuống được", mkdir: "Chưa tạo được thư mục",
    move: "Chưa đổi tên / di chuyển được", delete: "Chưa xoá được",
};
function failedLabel(kind) { return FAILED[kind] || "Chưa đồng bộ được"; }

// how the last sign-in ended, for the user ("" = nothing to say)
const LOGIN_RESULT = {
    declined: "Bạn đã không cho phép truy cập OneDrive",
    expired: "Hết thời gian đăng nhập, bấm Đăng nhập để thử lại",
    offline: "Không có mạng, kết nối mạng rồi bấm Đăng nhập lại",
    failed: "Chưa đăng nhập được, thử lại sau",
    // (Google: its Drive box left unticked on the consent page — audit 6.160.8 R1-17)
    scope: "Sell chưa được phép dùng Google Drive: bấm Đăng nhập lại và đánh dấu ô Google Drive",
};
function loginMessage(result) { return LOGIN_RESULT[result] || ""; }
// said before a sign-in: Google warns the project's app is not verified (it works, unreviewed — 6.160.0),
// which a first user would take for something wrong (audit 6.160.8 R4-F1)
const LOGIN_NOTE = { gdrive: "Google sẽ báo ứng dụng chưa được xác minh: bấm Nâng cao rồi Đi tới Sell để tiếp tục" };
function loginNote(account) { return LOGIN_NOTE[account] || ""; }

// a transfer event that starts or ends one (not a progress step): the queue counts changed
function transferBoundary(m, ev) {
    if (!ev || ev.event !== "transfer") return false;
    const known = !!(m && m.transfers && m.transfers[ev.path]);
    return !known || Number(ev.done) >= Number(ev.total);
}

// progress inside a transfer, gathered (audit 11 R5#1): the latest event per file; flushTransfers applies
// them in one go (m itself when none: no new object, nothing re-evaluates)
function pendTransfer(pend, ev) { const p = Object.assign({}, pend); p[ev.path] = ev; return p; }
function flushTransfers(m, pend) {
    const evs = Object.keys(pend || {}).map(k => pend[k]);
    return evs.length ? evs.reduce(applyEvent, m) : m;
}

// transfers in progress, as a list for a Repeater: { path, name, kind, done, total, pct }
function transferList(m) {
    return Object.keys((m && m.transfers) || {}).sort().map(p => {
        const t = m.transfers[p];
        return { path: p, name: shownName(p.split("/").pop()), kind: t.kind, done: t.done, total: t.total,
                 pct: t.total > 0 ? Math.min(1, t.done / t.total) : 0 };
    });
}

// the chip shows when something needs the user or something is moving
function attention(m) {
    if (!m || !m.state) return false;
    return m.state === "need-login" || m.state === "keyring-locked" || m.state === "app-revoked" || m.state === "disk-full" || m.state === "error" || m.deletesHeld > 0 || (m.failed || []).length > 0
        || Object.keys(m.transfers || {}).length > 0;
}

// why it paused by itself, in words (Vietnamese source strings, for I18n.tr)
const AUTO_LABEL = { metered: "Tạm dừng vì mạng tính phí", saver: "Tạm dừng vì đang tiết kiệm pin" };

// a file this big or more goes up in a session, with progress of its own (smaller: one request)
const BIG = 4 << 20;

// turned on but not starting (the daemon's start-error.json: a cause a restart does not fix) — why, in
// plain words (audit 6.159.10 UX-3 / R3-2: Settings said only "not running", the tray icon was gone)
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

// the tray icon (always there while OneDrive runs): the most pressing thing first, else the state.
// label: Vietnamese source string (I18n.tr); text: a count or ""; rows for the hover info: the drive's
// space, then the transfers ({ label, value, progress, level, upload }), the labels already plain words
// account: Google Drive has a glyph of its own while all is well (two clouds side by side looked the same)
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
    // the round as one bar (done / all), as OneDrive's own; then each file moving now (rows are kept by
    // name in the card — components/KeyedListModel.qml — so they do not flicker)
    const b = m.batch || {};
    if (b.total > 1) c.rows.push({ label: "Tiến độ", value: b.done + " / " + b.total, progress: b.done / b.total, level: "ok", upload: false, file: false });
    // (6 places kept the whole round — slots — so the buttons below do not jump as files come and go)
    const SLOTS = 6;
    for (const t of tr.slice(0, SLOTS))
        // (a small file goes in one request — no progress inside it: its size, not "0 B / 3 B")
        c.rows.push({ label: t.name, value: (t.kind === "upload" ? "↑ " : "↓ ") + (t.total >= BIG ? size(t.done) + " / " + size(t.total) : size(t.total)), progress: t.pct, level: "ok", upload: t.kind === "upload", file: true });
    // what failed: the file and, in plain words, what could not be done (value: a source string to translate)
    for (const f of (m.failed || []).slice(0, Math.max(0, SLOTS - Math.min(tr.length, SLOTS))))
        c.rows.push({ label: shownName(String(f.path || "").split("/").pop()) || (ACCOUNTS[account] || ACCOUNTS.onedrive).name, value: failedLabel(f.kind), progress: -1,
                      level: "high", upload: f.kind === "upload", file: true, failed: true });
    c.slots = b.total > 0 || tr.length > 0 ? SLOTS : c.rows.filter(r => r.file).length;
    return c;
}

// one Process for the service's commands: a command given while one runs waits for it, the last given
// wins (a Process already running ignores running = true — audit 6.159.10 F-20)
const PROC_IDLE = { running: false, next: null };
function procStart(st, cmd) {
    if (st && st.running) return { run: null, st: { running: true, next: cmd } };
    return { run: cmd, st: { running: true, next: null } };
}
function procDone(st) {
    if (st && st.next) return { run: st.next, st: { running: true, next: null } };
    return { run: null, st: PROC_IDLE };
}

// a name as shown: no control characters, no direction marks or overrides — a shared folder's names are
// someone else's ("photo<RLO>gpj.exe" read as "photoexe.jpg" — audit 6.159.10 F-28)
function shownName(s) {
    return String(s || "").replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");
}

// the activity list (the daemon's "activity"): what waits, how many in all, what finished lately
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
// recently deleted (the daemon's "deleted", 6.159.11.6): newest first, each with its folder under the mount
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
// why an item could not be brought back, in plain words (Vietnamese source string, for I18n.tr)
function undeleteProblem(err) {
    return /no longer in the (OneDrive )?recycle bin/.test(String(err || "")) ? "Mục này không còn trong thùng rác OneDrive"
                                                                           : "Chưa khôi phục được, thử lại sau";
}

// Auto-pause (6.159.11.9), as OneDrive's own "pause on a metered network / in battery saver": why it
// should pause now ("metered" / "saver" / ""), given what is so and what the user turned on
function autoReason(now, opts) {
    now = now || {}; opts = opts || {};
    if (opts.metered && now.metered) return "metered";
    if (opts.saver && now.saver && now.onBattery) return "saver"; // (on mains power: no pause — R3-7)
    return "";
}
// one step: { auto: paused by this, waived: the reason the user synced anyway } → what to send
// (sent: the pause is on its way — a status from before it, still unpaused, is not the user resuming)
const AUTO_START = { auto: false, waived: "", sent: false };
// pausedBy (the daemon's): "auto" — paused by this, though this shell's state is fresh (it started again:
// audit 6.159.10 UX-5, the pause was never taken up)
function autoStep(st, reason, paused, pausedBy) {
    st = st || AUTO_START;
    if (paused && pausedBy === "auto" && !st.auto) st = { auto: true, waived: "", sent: false };
    if (st.sent && paused) st = { auto: true, waived: "", sent: false };
    if (!reason) return { act: st.auto && (paused || st.sent) ? "resume" : "", st: AUTO_START };
    if (st.sent) return { act: "", st: st };
    if (st.auto && !paused) return { act: "", st: { auto: false, waived: reason, sent: false } };   // resumed by the user
    if (st.auto || paused || st.waived === reason) return { act: "", st: st };
    return { act: "pause", st: { auto: true, waived: "", sent: true } };
}

// connected (again): the daemon may have started again, its pause gone — a fresh state, not "the user
// resumed" (audit 6.159.10 F-07: it then synced on the metered network)
function autoOnConnect() { return AUTO_START; }

// folder backup (the daemon's "backup", 6.159.11.8): Desktop / Documents / Pictures moved into OneDrive
const BACKUP_LABEL = { DESKTOP: "Màn hình nền", DOCUMENTS: "Tài liệu", PICTURES: "Thư mục Ảnh" }; // (not "Ảnh": images in general — UX-12)
// why a folder is never backed up (the daemon's "problem", audit 6.159.10 F-05): Vietnamese, for I18n.tr
const BACKUP_PROBLEM = {
    "holds-drive": "Không sao lưu được: thư mục này chứa thư mục OneDrive",
    "other-drive": "Không sao lưu được: thư mục này đang được sao lưu ở ổ đám mây khác",
    "inside-drive": "Không cần sao lưu: thư mục này đã nằm trong OneDrive",
    "holds-home": "Không sao lưu được: thư mục này chứa cả thư mục nhà",
    "no-tool": "Không sao lưu được: máy thiếu gói xdg-user-dirs"
};
// what a backup row says, { text (source, for I18n.tr), args } — each line whole: no " · " before nothing
// when the folder is not on this machine (audit 6.159.10 UX-15)
function backupLine(b) {
    if (b.moving) return { text: "Đang chuyển %1 / %2 tệp", args: [b.moving.done, b.moving.total] };
    if (b.failed) return { text: "Chưa chuyển xong — bật lại để chuyển tiếp", args: [] };
    if (b.on && b.left > 0) return { text: "Đã sao lưu vào %1 · %2 tệp có tên OneDrive không nhận vẫn ở %3", args: [b.target, b.left, b.local] };
    if (b.on) return { text: "Đã sao lưu vào %1", args: [b.target] };
    if (b.problem) return { text: b.problem, args: [] };
    return b.local ? { text: "%1 · bật để chuyển vào OneDrive", args: [b.local] } : { text: "Bật để chuyển vào OneDrive", args: [] };
}
// a backup switch flicked (audit 11 R4#3): turning one on moves the folder — asked first ("ask"); taking up
// a move that failed ("start") and turning off ("stop") go straight
function backupToggle(b, on) { return !on ? "stop" : (b && b.failed) ? "start" : "ask"; }
// what the folder holds, for the question: "files\nbytes" (find | wc -l; du -sb) → { files, bytes } | null
function backupStats(text) {
    const p = String(text ?? "").trim().split(/\s+/).map(Number);
    return p.length >= 2 && p.slice(0, 2).every(n => Number.isFinite(n) && n >= 0) ? { files: p[0], bytes: p[1] } : null;
}
// the count of a backup folder: its path, then files and bytes; only the path when a part failed (errors were
// thrown away and the count shown as if whole — audit 6.160.8 R1-18)
function backupCountCommand(dir) {
    return ["sh", "-c", 'printf "%s\\n" "$1"; n=$(find "$1" -type f -printf . 2>/dev/null) || exit 1; ' +
            'b=$(du -sb -- "$1" 2>/dev/null) || exit 1; printf "%s %s\\n" "${#n}" "${b%%[[:space:]]*}"', "sh", String(dir)];
}
// what backupCountCommand said, for the folder dir: { files, bytes } · { failed: true } · null (another
// folder's: a count asked before this one)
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

// what an operation does, in a word (Vietnamese source string, for I18n.tr)
const KIND_LABEL = { upload: "Tải lên", download: "Tải xuống", mkdir: "Tạo thư mục", move: "Đổi tên / di chuyển", delete: "Xoá" };

// one round of work (since the queue was last empty): how much of it is done, for one steady bar
function batch(prev, queued) {
    const q = Math.max(0, Number(queued) || 0);
    if (q === 0) return { total: 0, done: 0 };
    if (!prev || !(prev.total > 0)) return { total: q, done: 0 };
    const done = Math.max(prev.done, prev.total - q);
    return { total: Math.max(prev.total, done + q), done: done };
}

// a folder for the drive (Settings → OneDrive folder): "" when it may be used, else why not (Vietnamese
// source string). entries: what the folder holds now (-1 = it does not exist yet: made by the daemon)
// the folder could not be looked into (its check gave no answer): not taken for an empty one (F-20)
const DIR_UNCHECKED = "Không kiểm tra được thư mục này, chọn thư mục khác";
// Reinstall after a failed build (audit 6.160.8 R1-13): the drives the install chose — each one's
// "install-pending" marker, its folder in it ("" = the default; null = no marker); none at all (an install
// before the marker): OneDrive, as before. Never one the user did not choose.
const ACCOUNTS_ORDER = ["onedrive", "gdrive"];
function reinstallTargets(pending) {
    const t = ACCOUNTS_ORDER.filter(a => pending && pending[a] !== null && pending[a] !== undefined);
    return t.length ? t : ["onedrive"];
}
// its command: build, the folder chosen given to the program (refused: not turned on elsewhere), turned on,
// the marker gone
function reinstallCommand(script, account, unit, pendingFile, dir) {
    return ["sh", "-c", 'bash "$1" >/dev/null 2>&1 || exit 1; ' +
            'b=$(command -v sell-onedrive || echo "$HOME/.local/bin/sell-onedrive"); ' +
            'if [ -n "$5" ]; then "$b" --account "$2" folder "$5" || exit 2; fi; ' +
            'systemctl --user enable --now "$3" || exit 3; rm -f -- "$4"',
            "sh", String(script), String(account), String(unit), String(pendingFile), String(dir || "")];
}
// the folder check (prints -1 none · 0 empty · 1 holds something); nothing at all when it can't read the
// folder (find's failure was hidden behind "| head | wc", an unreadable folder taken for empty — audit
// 6.160.8 R1-18)
// saves of a drive's settings one after another: a second read the file before the first was written and
// replaced its callback — a key lost (audit 6.160.8 N4). done(ok) once a save is written (ok) or failed (the
// ones waiting dropped: said once, the file left as it is).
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
// A second line: the folder as it really is, links resolved (realpath -m: what is missing kept as named) —
// one folder by two names was taken for two (audit 6.160.8 R3b-L1)
function dirCheckCommand(dir) {
    // (not there: said so only when the nearest folder above can be entered — one that can't hides what is
    // in it, EACCES is not "not there": audit 6.160.8 N6)
    return ["sh", "-c", 'if [ ! -e "$1" ]; then a=$(dirname -- "$1"); while [ ! -e "$a" ]; do a=$(dirname -- "$a"); done; ' +
            '[ -x "$a" ] || exit 1; echo -1; else ' +
            '[ -d "$1" ] || exit 1; n=$(find "$1" -mindepth 1 -maxdepth 1 -print -quit) || exit 1; ' +
            'if [ -n "$n" ]; then echo 1; else echo 0; fi; fi; r=$(realpath -m -- "$1" 2>/dev/null) || r=""; echo "$r"; ' +
            // (a third: the drive data it is inside — a folder above it, as named or really, with a .sell-place
            // file: the daemon refuses it at its start, F5)
            'for p in "$1" "$r"; do [ -n "$p" ] || continue; a=$p; while :; do ' +
            'if [ -f "$a/.sell-place" ] && [ ! -L "$a/.sell-place" ]; then echo "$a"; exit 0; fi; ' +
            '[ "$a" = / ] || [ "$a" = . ] && break; a=$(dirname -- "$a"); done; done; echo', "sh", String(dir)];
}
// its answer: { entries, real, inside } (real / inside "" when not said); null when the check failed
function dirCheckOf(text) {
    const l = String(text || "").split("\n");
    const n = parseInt((l[0] || "").trim(), 10);
    return isNaN(n) ? null : { entries: n, real: (l[1] || "").trim(), inside: (l[2] || "").trim() };
}
// other: the other cloud drive's folder ("" = none)
// a folder as it is named: "." and ".." gone, one "/" between names (audit 6.160.8 R1-03: /d/B/../Cloud/x was
// taken for a folder apart from /d/Cloud)
function cleanPath(p) {
    const out = [];
    for (const n of String(p || "").split("/")) {
        if (n === "..") out.pop();
        else if (n && n !== ".") out.push(n);
    }
    return "/" + out.join("/");
}
// where a drive's downloaded data is kept when its folder is on another disk (place.Beside: the name kept whole)
function besideData(mount) {
    const m = cleanPath(mount), i = m.lastIndexOf("/");
    return m.slice(0, i) + "/." + m.slice(i + 1) + "-data";
}
// opt.stores: where the other drive keeps its data (its state folder — the default store in it —, the store it
// really uses); opt.real: the folder with links resolved (dirCheckOf). Both names of the folder are checked
// (audit 6.160.8 N1, R3b-L1).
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
    // (inside a folder marked as a drive's data — the other's, moving or stopped, or this one's own: F5)
    if (opt && opt.inside) return "Không chọn được thư mục nằm trong dữ liệu của một ổ đám mây";
    const stores = ((opt && opt.stores) || []).filter(s => s && String(s)[0] === "/").map(cleanPath);
    if (names.some(n => stores.some(s => around(n, s))))
        return "Không chọn được thư mục nằm trong hoặc chứa dữ liệu của ổ đám mây khác";
    if (entries > 0 && d !== String(mount || "").replace(/\/+$/, "")) return "Thư mục này đang có tệp — chọn một thư mục trống";
    return "";
}

// what the folder's row says (6.160.7): the contents go to the folder's disk — or where they stayed, and why
const FILES_HERE = "Nơi các tệp OneDrive hiện ra; dữ liệu đã tải nằm cùng ổ với thư mục này. Chọn một thư mục trống";
const FILES_SPACE = "Dữ liệu đã tải vẫn ở %1 vì ổ của thư mục này không đủ chỗ trống";
const FILES_OTHER = "Dữ liệu đã tải vẫn ở %1 vì không lưu được vào ổ của thư mục này";
function filesLine(files) {
    if (!files || !files.problem) return { text: FILES_HERE, args: [] };
    return { text: files.problem === "space" ? FILES_SPACE : FILES_OTHER, args: [files.dir] };
}

// Desktop notices, as OneDrive's own: what changed between two models (and an event's counts) that the
// user should know even with nothing open. Each said once, when it starts; nothing at the first status
// (before.state "": what is already so is not news). title / body: Vietnamese source strings for I18n.tr,
// with %1 = arg.
const NOTICES = {
    deletes: { title: "Xoá %1 mục?", body: "Nhiều mục trong OneDrive bị xoá cùng lúc. Xoá cả trên mây, hay giữ lại (các mục hiện lại)?", urgency: "critical", icon: "dialog-warning",
               actions: [{ key: "delete", label: "Xoá trên OneDrive" }, { key: "keep", label: "Giữ lại" }] },
    conflict: { title: "OneDrive: tệp bị sửa ở cả hai nơi", body: "Đã giữ cả hai bản của %1 tệp: bản của máy này mang thêm tên máy", urgency: "normal", icon: "dialog-information" },
    failed: { title: "OneDrive chưa đồng bộ được %1 tệp", body: "Sẽ tự thử lại; xem chi tiết trên khay hệ thống", urgency: "normal", icon: "dialog-warning" },
    full: { title: "OneDrive sắp đầy", body: "Đã dùng %1% dung lượng — tệp mới có thể không tải lên được", urgency: "critical", icon: "drive-harddisk" },
    // (installed, never signed in: the first status — audit 11 R4#4)
    firstLogin: { title: "Đăng nhập OneDrive", body: "OneDrive đã cài xong; đăng nhập ở Cài đặt → Ngày giờ & khởi động → Ổ mạng & đám mây để bắt đầu đồng bộ", urgency: "normal", icon: "dialog-password" },
    login: { title: "Cần đăng nhập lại OneDrive", body: "Tệp đã có trên máy vẫn mở được; đăng nhập trong Cài đặt để đồng bộ tiếp", urgency: "normal", icon: "dialog-password" },
};
// a notice's button pressed (notify-send prints its key) → the daemon's command; "" = dismissed
function noticeAction(out) {
    return { delete: "confirmDeletes", keep: "keepDeletes" }[String(out || "").trim()] || "";
}
// once: { loginTold } — the first status being need-login is told once a session (audit 11 R4#4)
function notices(before, after, ev, once) {
    const out = [];
    const say = (key, arg) => out.push(Object.assign({ key: key, arg: arg }, NOTICES[key]));
    if (once && !once.loginTold && after && after.state === "need-login" && (!before || !before.state)) say("firstLogin", 0);
    if (ev && (ev.event === "sent" || ev.event === "synced")) {
        const c = Number((ev.stats || {}).Conflicts) || 0;
        if (c > 0) say("conflict", c);
    }
    if (!before || !after || !before.state) return out;
    // (again when more are deleted: the old notice's "Delete" would cover only what it told — F-R2-02)
    if (after.deletesHeld > (before.deletesHeld || 0)) say("deletes", after.deletesHeld);
    const fa = (after.failed || []).length;
    if (fa > 0 && (before.failed || []).length === 0) say("failed", fa);
    const pa = (after.quota || {}).pct || 0, pb = (before.quota || {}).pct || 0;
    if (pa >= 0.95 && pb < 0.95 && pb > 0) say("full", Math.round(pa * 100));
    if (after.state === "need-login" && before.state !== "need-login") say("login", 0);
    return out;
}

// speed limits offered (MB/s; 0 = none), as the choices of Settings → OneDrive
const SPEED_MB = [0, 1, 5, 10, 50];

// Pause syncing for… (hours), as OneDrive's own menu
const PAUSE_HOURS = [2, 8, 24];

// what the tray card offers (Vietnamese source labels; brand: said with the drive's name, %1 = hours).
// Nothing that needs the daemon while it is not connected, or before its first status (audit 6.160.8 R1-16:
// Open / Sync / Pause did nothing then) — Settings says why.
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

// a state event that pauses or takes up again: it carries no "until when", so the status is asked again
function pauseChanged(m, ev) {
    return !!(m && ev && ev.event === "state" && (ev.state === "paused") !== !!m.paused);
}

// a path under the mount (pin / free only act there)
function underMount(path, mount) {
    if (!path || !mount) return false;
    const m = String(mount).replace(/\/+$/, "");
    return String(path) === m || String(path).startsWith(m + "/");
}

// how long the copy here of a file deleted elsewhere stays (onedrive.json keepDeletedDays, as the daemon
// reads it: a positive number, else 7) — Settings says it (audit 6.159.10 F-R2-16)
function keepDeletedDays(o) {
    const d = o && o.keepDeletedDays;
    return typeof d === "number" && d > 0 ? d : 7;
}

// scripts/onedrive-build.sh --check's answer: "ok" / "stale" (the daemon older than this shell: Settings
// offers to update it — audit 6.159.10 R3-6) / "missing"; anything else unknown ("")
function buildCheck(out) {
    const s = String(out || "").trim();
    return s === "ok" || s === "stale" || s === "missing" ? s : "";
}

// running and signed in (a state known, not "need-login"): rows that act on the drive show only then —
// before, a backup switch could only fail (audit 6.159.10 UX-8)
function signedIn(running, state) {
    return !!running && !!state && state !== "need-login";
}

// onedrive.json keys the daemon takes while running (the limit command, item as named) — no restart (UX-6)
const LIVE_OPTIONS = { uploadKBps: "upload", downloadKBps: "download", cacheLimitGB: "cacheGB", keepDeletedDays: "keepDays" };
// the daemon's limit command for an option taken while running ({ item, kbps, value }); null: a restart
function liveArgs(key, value) {
    if (!Object.prototype.hasOwnProperty.call(LIVE_OPTIONS, key)) return null;
    const item = LIVE_OPTIONS[key], n = Number(value) || 0;
    return item === "upload" || item === "download" ? { item, kbps: n, value: 0 } : { item, kbps: 0, value: n };
}

// the cache size (GB) and the days a file deleted elsewhere is kept here: the choices, as the daemon's
// defaults [20] / [7] (config.go) — Settings (audit 6.159.10 UX-18)
const CACHE_GB = [5, 10, 20, 50, 100];
const KEEP_DAYS = [1, 3, 7, 30];
function cacheLimitGB(o) {
    const g = o && o.cacheLimitGB;
    return typeof g === "number" && g > 0 ? g : 20;
}

// the Activity row's line: what waits counted as the Transfers row counts it (the status, each second) —
// the activity list's own count includes deletions held for a confirmation and lags (UX-18)
function activityLine(model, activity) {
    const n = Number(model && model.queued) || 0;
    return n > 0 ? { text: "%1 thao tác đang chờ", args: [n] } : { text: "Không có gì đang chờ", args: [] };
}

// asked every 2 s while Settings shows OneDrive (the backup state too: changed elsewhere, or the daemon
// restarted, it was kept old — audit 6.159.10 UX-9)
const WATCH = ["activity", "deleted", "backup"];
// what each of WATCH asks for: the activity list what it shows — 10, or all ("Show all"; the daemon's most,
// pendingMax) — not 500 looked up every 2 s (audit 6.159.10 P5-6); 0 for the others
// how often the shell asks: the status every 15 s connected (events carry the rest); not connected, a try
// every 5 s — every 60 s with the service turned off, the daemon is not coming (audit 6.159.10 P5-10)
// missed: the checks in a row that found no daemon (audit 11 R1#5) — 5 s three times, 15 s three times, then a minute
// the socket looked at before a connect: prints its inode:mtime (nothing, exit ≠ 0, when it is not a socket).
// One that refused a connect (its daemon died, the file left) is tried again only once it is another file —
// each failed connect logged a WARN every 60 s (audit 6.160.8 R3b-L2)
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

// how long the answer to a command stays in Settings (UX-11: it stayed for good)
const MESSAGE_MS = 6000;

// one key of onedrive.json set, merged into the file's text as it is now (keys written outside the shell —
// clientId… — kept; audit 11 R1#1) → the new text; null when the text is not a JSON object (left as it is)
function mergeOption(text, key, value) {
    let o;
    try { o = JSON.parse(String(text ?? "").trim() || "{}"); } catch (e) { return null; }
    if (!o || typeof o !== "object" || Array.isArray(o)) return null;
    o[key] = value;
    return JSON.stringify(o, null, 2) + "\n";
}

if (typeof module !== "undefined") module.exports = { sockProbeCommand, sockProbeOf, saveQueue, dirCheckOf, clientCopyMessage, quotaTitle, disableCommand, pendTransfer, flushTransfers, backupToggle, backupStats, backupCountCommand, backupCountOf, mergeOption, pollMs, watchMax, liveArgs, CACHE_GB, KEEP_DAYS, cacheLimitGB, activityLine, stampFormat, backupLine, messagePlace, MESSAGE_MS, WATCH, LIVE_OPTIONS, signedIn, loginNote, buildCheck, keepDeletedDays, DIR_UNCHECKED, dirCheckCommand, reinstallTargets, reinstallCommand, PROC_IDLE, procStart, procDone, shownName, commandMessage, autoOnConnect, ACCOUNTS, brand, CLIENT_COPY, NOT_RUNNING, notRunningReason, fromAccountChange, ACCOUNT_UNSENT, ACCOUNT_NONE, ACCOUNT_BACKUP, request, parseLine, STATES, stateInfo, size, usage, fromStatus, applyEvent, transferBoundary, failedLabel, loginMessage, transferList, attention, tray, underMount, mountDirProblem, cleanPath, besideData, filesLine, trayActions, FILES_HERE, FILES_SPACE, FILES_OTHER, PAUSE_HOURS, pauseChanged, SPEED_MB, NOTICES, notices, batch, BIG, fromActivity, KIND_LABEL, noticeAction, fromDeleted, undeleteProblem, autoReason, AUTO_START, autoStep, AUTO_LABEL, BACKUP_LABEL, BACKUP_PROBLEM, fromBackup };
