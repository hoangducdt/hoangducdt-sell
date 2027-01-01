import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import qs.components
import "../../../lib/fileops.js" as O
import "../../../lib/filebrowser.js" as FB
import "../../../lib/clipboard.js" as C
import "../../../lib/filearchive.js" as A
import "../../../lib/proc.js" as Proc

Item {
    id: root

    required property var backend
    property var board: O.clip("", [])
    property var undos: []
    property var jobs: ({})
    property var tracks: ({})
    property bool paused: false
    property bool check: false
    property bool front: true
    readonly property var current: { const id = Object.keys(jobs).find(k => tracks[k]); return id === undefined ? null : { id: Number(id), job: jobs[id], track: tracks[id] }; }
    readonly property var progress: current ? current.track : null
    readonly property bool canPause: paused || Object.keys(jobs).some(k => tracks[k] && O.pausable(jobs[k].op))
    property var clashes: []
    readonly property var clash: clashes.length ? clashes[0] : null
    property var locks: []
    readonly property var locked: locks.length ? locks[0] : null
    readonly property bool busy: Object.keys(jobs).length > 0 || trasher.running || rotator.running || checking
    property var asks: ({})
    property int armed: 0
    property int nextKey: 1
    property bool checking: false
    readonly property bool canPaste: true

    signal said(string text)
    signal made(string path)
    signal touched()

    function _start(op: string, line: string, info: var): void {
        if (!line) return;
        const id = JSON.parse(line).id;
        const next = Object.assign({}, jobs);
        next[id] = Object.assign({ op }, info || {});
        jobs = next;
        backend.send(line);
        if (paused && O.pausable(op)) backend.send(O.pauseLine(id, true));
    }
    function _end(id: int): var {
        const job = jobs[id];
        if (!job) return null;
        const next = Object.assign({}, jobs);
        delete next[id];
        jobs = next;
        _track(id, null);
        if (!Object.keys(next).some(k => O.pausable(next[k].op))) paused = false;
        clashes = O.askDone(clashes, id);
        return job;
    }
    function _track(id: int, t: var): void {
        const next = Object.assign({}, tracks);
        if (t) next[id] = t;
        else delete next[id];
        tracks = next;
    }
    function pause(on: bool): void {
        paused = on;
        for (const id in jobs) {
            if (!O.pausable(jobs[id].op)) continue;
            backend.send(O.pauseLine(Number(id), on));
            if (tracks[id]) _track(Number(id), O.rested(tracks[id]));
        }
    }
    function _tell(job: var, t: var, m: var, failed: int): void {
        if (m.cancelled || !O.worthTelling(job, t, front)) return;
        const title = failed ? I18n.tr("Xong, có %1 mục bị lỗi").arg(failed) : ({ move: I18n.tr("Đã chuyển xong"), pack: I18n.tr("Đã nén xong"), extract: I18n.tr("Đã giải nén xong") })[job.op] ?? I18n.tr("Đã chép xong");
        Quickshell.execDetached(Proc.notifyArgv(title, t.allFiles > 1 ? I18n.tr("%1 tệp").arg(t.allFiles) : t.name, { icon: "system-file-manager" }));
    }
    function _remember(step: var): void {
        if (!step) return;
        step.key = nextKey++;
        undos = undos.concat([step]).slice(-30);
        if (step && step.kind === "trash") _stamp(step, false);
    }
    function _stamp(step: var, check: bool): void {
        const id = backend.stamps(step.paths), next = Object.assign({}, asks);
        next[id] = { step, check };
        asks = next;
        if (check) checking = true;
    }
    function _stamped(id: int, stamps: var): void {
        const ask = asks[id];
        if (!ask) return;
        const next = Object.assign({}, asks);
        delete next[id];
        asks = next;
        if (!ask.check) { undos = undos.map(s => s.key === ask.step.key ? Object.assign({}, s, { stamps }) : s); return; }
        checking = false;
        if (O.sameStamps(ask.step.stamps, stamps) || root.armed === ask.step.key) {
            armed = 0;
            trash(ask.step.paths, false, true);
            return;
        }
        armed = ask.step.key;
        undos = undos.concat([ask.step]);
        said(I18n.tr("Đã thay đổi sau khi tạo; hoàn tác lần nữa để vẫn bỏ vào thùng rác"));
    }

    function _share(): void {
        const text = O.uriListText(board.paths);
        board = O.shared(board, false);
        if (!text) return;
        const sent = board;
        const p = pipe.createObject(root, { command: O.clipWriteArgv(), input: text, once: true });
        p.done.connect(code => {
            if (code === 0) { if (root.board === sent) root.board = O.shared(sent, true); }
            else said(I18n.tr("Không ghi được bảng tạm của hệ thống; dán trong cửa sổ này vẫn dùng danh sách vừa chọn"));
        });
        p.running = true;
    }
    Component { id: pipe; PipeProcess {} }
    function cut(paths: var): void { board = O.clip("cut", paths); _share(); said(I18n.tr("Đã cắt %1 mục").arg(board.paths.length)); }
    function copy(paths: var): void { board = O.clip("copy", paths); _share(); said(I18n.tr("Đã chép %1 mục").arg(board.paths.length)); }
    function paste(dir: string): void {
        if (clipReader.running) return;
        clipReader.dir = dir;
        clipReader.running = true;
    }
    function _paste(dir: string, from: var): void {
        const use = O.pickPaste(board, from);
        const op = O.pasteOp(use);
        if (!op) { said(I18n.tr("Bảng tạm không có tệp nào")); return; }
        _start(op, O.copyLine(backend.nextId++, op, use.paths, dir, null, check), { undo: true });
        board = use === board ? O.afterPaste(board) : O.clip("", []);
    }
    function cloud(how: string, paths: var): void { _start("cloud", O.cloudLine(backend.nextId++, how, paths), { cloud: true }); }
    function link(how: string, path: string): void { _start("link", O.linkLine(backend.nextId++, how, path), { link: how }); }
    function drop(plan: var, dir: string): void {
        if (plan.src.length) _start(plan.op, O.copyLine(backend.nextId++, plan.op, plan.src, dir, null, check), { undo: true });
        else if (plan.foreign) said(I18n.tr("Chỉ thả được tệp, thư mục trên máy này"));
    }
    function place(paths: var, dir: string): void { _start("copy", O.copyLine(backend.nextId++, "copy", paths, dir), { undo: true, select: true }); }
    function pack(paths: var, dir: string, name: string, ext: string, secret: string, opts: var): void { _start("pack", A.packLine(backend.nextId++, paths, dir, name, ext, secret, opts), { undo: true, select: true }); }
    function extract(paths: var, dir: string, secret: string): void { _start("extract", A.extractLine(backend.nextId++, paths, dir, secret), { undo: true, select: true, dir, tried: secret !== "" }); }
    function unlock(secret: string): void {
        const l = locked;
        if (!l) return;
        locks = locks.slice(1);
        if (secret !== "") extract([l.path], l.dir, secret);
    }
    function touch(dir: string, name: string): void {
        const real = FB.realPath(dir);
        if (!real) { said(I18n.tr(O.errorKey("other"))); return; }
        if (toucher.running) return;
        toucher.made = FB.encode(real === "/" ? "/" + name : real + "/" + name);
        toucher.command = O.newFileArgv(real, name);
        toucher.running = true;
    }
    function mkdir(dir: string, name: string): void { _start("mkdir", O.mkdirLine(backend.nextId++, dir, name), { undo: true, select: true }); }
    function rename(path: string, name: string): void { _start("rename", O.renameLine(backend.nextId++, path, name), { undo: true, select: true }); }
    property var trashLater: []
    property var undoRuns: ({})
    property int nextRun: 1
    function _undoRun(n: int): int {
        const id = nextRun++, next = Object.assign({}, undoRuns);
        next[id] = { left: n, ok: true };
        undoRuns = next;
        return id;
    }
    function _undoPart(id: int, ok: bool): void {
        const r = O.undoPart(undoRuns[id], ok), next = Object.assign({}, undoRuns);
        if (r.left > 0) next[id] = r;
        else delete next[id];
        undoRuns = next;
        if (r.left === 0 && r.ok) said(I18n.tr("Đã hoàn tác"));
    }
    function _trashNext(): void {
        if (trasher.running || !trashLater.length) return;
        const t = trashLater[0];
        trashLater = trashLater.slice(1);
        trash(t.paths, t.keep, t.undoing);
    }
    function trash(paths: var, keep: bool, undoing: bool): void {
        const real = paths.map(p => FB.realPath(p)).filter(p => p !== "");
        if (!real.length) return;
        if (trasher.running) { trashLater = trashLater.concat([{ paths: paths, keep: keep !== false, undoing: undoing === true }]); return; }
        trasher.paths = real;
        trasher.keep = keep !== false;
        trasher.undoing = undoing === true;
        trasher.restoring = false;
        trasher.command = O.trashArgv(real);
        trasher.running = true;
    }
    function rotate(paths: var, how: string, keep: bool): void {
        const real = paths.map(p => FB.realPath(p)).filter(p => p !== "");
        if (!real.length || rotator.running) return;
        rotator.paths = paths;
        rotator.how = how;
        rotator.keep = keep !== false;
        rotator.command = O.rotateArgv(Quickshell.shellDir, how, real);
        rotator.running = true;
    }
    function answer(how: string, all: bool): void { if (clash) { backend.send(O.answerLine(clash.id, how, all)); clashes = O.askDone(clashes, clash.id); } }
    function cancel(): void { for (const id in jobs) backend.send(O.cancelLine(Number(id))); }
    function undo(): void {
        if (!undos.length || busy) return;
        const step = undos[undos.length - 1];
        undos = undos.slice(0, -1);
        if (step.kind === "trash") { _stamp(step, true); return; }
        if (step.kind === "rotate") rotate(step.paths, step.how, false);
        else if (step.kind === "rename") _start("rename", O.renameLine(backend.nextId++, step.path, step.name), { select: true, undone: _undoRun(1) });
        else if (step.kind === "move") { const run = _undoRun(step.groups.length); for (const g of step.groups) _start("move", O.copyLine(backend.nextId++, "move", g.src, g.dir, g.names), { undone: run }); }
        else if (step.kind === "restore" && !trasher.running) {
            trasher.paths = step.paths;
            trasher.restoring = true;
            trasher.keep = false;
            trasher.command = O.restoreArgv(Quickshell.shellDir, step.paths);
            trasher.running = true;
        }
    }

    Connections {
        target: root.backend
        function onJobProgress(m: var): void { if (root.jobs[m.id] && !(root.paused && O.pausable(root.jobs[m.id].op))) root._track(m.id, O.track(root.tracks[m.id], m, Date.now())); }
        function onJobClash(m: var): void { if (root.jobs[m.id]) { root.clashes = O.askLater(root.clashes, m); if (root.tracks[m.id]) root._track(m.id, O.rested(root.tracks[m.id])); } }
        function onJobLink(m: var): void {
            const job = root._end(m.id);
            if (!job) return;
            if (job.link === "web") { Qt.openUrlExternally(m.url); return; }
            const c = C.copyTextCmd(m.url);
            Quickshell.execDetached({ command: c.command, environment: c.environment });
            root.said(job.link === "linkEdit" ? I18n.tr("Đã chép liên kết: ai có liên kết đều xem và sửa được") : I18n.tr("Đã chép liên kết: ai có liên kết đều xem được"));
        }
        function onFailed(id: int, code: string): void { if (root.asks[id]) root._stamped(id, []); else if (root._end(id)) root.said(I18n.tr(O.errorKey(code))); }
        function onStamped(id: int, stamps: var): void { root._stamped(id, stamps); }
        function onJobDone(m: var): void {
            const track = root.tracks[m.id], job = root._end(m.id);
            if (!job) return;
            if (job.undo) root._remember(O.undoFor(m));
            const ask = A.wantSecret(m.failed);
            if (job.op === "extract" && ask.locked.length) root.locks = root.locks.concat(ask.locked.map(l => Object.assign(l, { dir: job.dir, wrong: job.tried })));
            const failed = job.op === "extract" ? ask.rest : m.failed || [];
            if (failed.length) root.said(I18n.tr(O.errorKey(failed[0].code)) + ": " + failed[0].name + (failed.length > 1 ? " (+" + (failed.length - 1) + ")" : ""));
            else if (m.cancelled) root.said(I18n.tr("Đã dừng"));
            root._tell(job, track, m, failed.length);
            if (job.undone) root._undoPart(job.undone, !failed.length && !m.cancelled && !(m.skipped > 0));
            if (job.select && m.made && m.made.length) root.made(m.made[0].to);
            if (job.cloud) root.touched();
        }
    }
    Process {
        id: rotator
        property var paths: []
        property string how: ""
        property bool keep: true
        onExited: code => {
            root.touched();
            if (code !== 0 && code !== 3) { root.said(I18n.tr(O.errorKey("other"))); return; }
            if (keep) root._remember({ kind: "rotate", how: O.opposite(how), paths: paths });
            if (!keep && code === 0) root.said(I18n.tr("Đã hoàn tác"));
            if (code === 3) root.said(I18n.tr("Có ảnh không xoay được mà giữ nguyên chất lượng nên đã để nguyên"));
        }
    }
    Process {
        id: toucher
        property string made: ""
        onExited: code => {
            if (code !== 0) { root.said(I18n.tr(O.errorKey(O.newFileError(code)))); return; }
            root._remember({ kind: "trash", paths: [made] });
            root.made(made);
        }
    }
    Process {
        id: clipReader
        property string dir: ""
        command: O.clipReadArgv()
        stdout: StdioCollector { onStreamFinished: root._paste(clipReader.dir, O.parseClipRead(text)) }
    }
    Process {
        id: trasher
        property var paths: []
        property bool restoring: false
        property bool keep: true
        property bool undoing: false
        stdout: StdioCollector { id: out }
        onExited: code => {
            Qt.callLater(root._trashNext);
            if (restoring) { root.said(code !== 0 ? I18n.tr("Không khôi phục được từ thùng rác") : I18n.tr("Đã khôi phục %1 mục").arg(paths.length)); return; }
            const r = O.trashed(paths, out.text);
            if (keep && r.gone.length) root._remember(O.undoFor({ op: "trash", paths: r.gone }));
            if (!r.left.length) { root.said(undoing ? I18n.tr("Đã hoàn tác") : I18n.tr("Đã đưa %1 mục vào thùng rác").arg(r.gone.length)); return; }
            const name = r.left[0].slice(r.left[0].lastIndexOf("/") + 1);
            root.said(I18n.tr("Không đưa được vào thùng rác") + ": " + name + (r.left.length > 1 ? " (+" + (r.left.length - 1) + ")" : ""));
        }
    }
}
