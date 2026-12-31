import json
import os
import sys
import tempfile
import threading
import time
from urllib.parse import unquote, urlsplit

import libtorrent as lt

ENCRYPTION = {
    "allow": (lt.enc_policy.pe_enabled, lt.enc_level.pe_both),
    "force": (lt.enc_policy.pe_forced, lt.enc_level.pe_both),
    "off": (lt.enc_policy.pe_disabled, lt.enc_level.pe_plaintext),
}
ALERTS = (
    lt.alert.category_t.error_notification
    | lt.alert.category_t.status_notification
    | lt.alert.category_t.storage_notification
)
ALLOW_MISSING_PIECE_LAYER = 1
FLUSH_AGAIN = 30
SPARSE = lt.storage_mode_t.storage_mode_sparse
ALLOCATE = lt.storage_mode_t.storage_mode_allocate

out_lock = threading.Lock()


def say(event):
    line = json.dumps(event, ensure_ascii=False, separators=(",", ":"))
    with out_lock:
        sys.stdout.write(line + "\n")
        sys.stdout.flush()


def write_file(path, data, replace=True):
    fd, temp = tempfile.mkstemp(dir=os.path.dirname(path) or ".", prefix=".sell-", suffix=".part")
    try:
        try:
            os.write(fd, data)
            os.fsync(fd)
        finally:
            os.close(fd)
        if replace:
            os.replace(temp, path)
        else:
            os.link(temp, path)
    finally:
        if os.path.exists(temp):
            os.remove(temp)


def hex_of(digest):
    text = str(digest)
    return "" if set(text) <= {"0"} else text


def through(proxy):
    p = urlsplit(proxy)
    named = p.username is not None
    kinds = lt.proxy_type_t
    kind = kinds.none
    if p.hostname:
        if p.scheme.startswith("socks5"):
            kind = kinds.socks5_pw if named else kinds.socks5
        else:
            kind = kinds.http_pw if named else kinds.http
    return {
        "proxy_type": int(kind),
        "proxy_hostname": p.hostname or "",
        "proxy_port": p.port or (1080 if p.scheme.startswith("socks5") else 443 if p.scheme == "https" else 80),
        "proxy_username": unquote(p.username or ""),
        "proxy_password": unquote(p.password or ""),
        "proxy_hostnames": True,
        "proxy_peer_connections": True,
        "proxy_tracker_connections": True,
    }


class Job:
    def __init__(self, number, order):
        self.number = number
        self.order = order
        self.handle = None
        self.meta_sent = False
        self.started = False
        self.finished = False
        self.flushing = None
        self.unloading = False
        self.own_trackers = None
        self.peers = []
        self.renewing = None
        self.final = ""
        self.settled = False
        self.added = time.monotonic()


class Session:
    def __init__(self, state_dir):
        self.state_dir = state_dir
        self.jobs = {}
        self.by_hash = {}
        self.lock = threading.Lock()
        self.config = {}
        params = lt.session_params()
        dht = os.path.join(state_dir, "dht.state")
        if os.path.isfile(dht):
            try:
                with open(dht, "rb") as f:
                    params = lt.read_session_params(f.read(), lt.save_state_flags_t.save_dht_state)
            except Exception:
                params = lt.session_params()
        params.settings = {"alert_mask": ALERTS, "listen_interfaces": "127.0.0.1:0", "enable_dht": False,
                           "enable_lsd": False, "enable_upnp": False, "enable_natpmp": False}
        self.ses = lt.session(params)

    def settings(self, c):
        self.config = c
        port = int(c.get("port", 0))
        utp = bool(c.get("utp", True))
        policy, level = ENCRYPTION.get(c.get("encryption", "allow"), ENCRYPTION["allow"])
        listen = c.get("listen") or os.environ.get("SELL_TORRENT_LISTEN") or f"0.0.0.0:{port},[::]:{port}"
        local = listen.startswith("127.")
        self.ses.apply_settings({
            **through(c.get("proxy") or ""),
            "user_agent": "Sell/" + lt.__version__,
            "listen_interfaces": listen,
            "connections_limit": max(20, min(2000, int(c.get("connections", 500)))),
            "max_out_request_queue": 1500,
            "download_rate_limit": max(0, int(c.get("down", 0))),
            "upload_rate_limit": max(0, int(c.get("up", 0))),
            "enable_dht": bool(c.get("dht", True)) and not local,
            "enable_lsd": bool(c.get("lsd", True)) and not local,
            "enable_incoming_utp": utp,
            "enable_outgoing_utp": utp,
            "out_enc_policy": policy,
            "in_enc_policy": policy,
            "allowed_enc_level": level,
            "announce_to_all_trackers": True,
            "announce_to_all_tiers": True,
            "active_downloads": -1,
            "active_seeds": -1,
            "active_limit": -1,
            "active_checking": -1,
            "enable_upnp": bool(c.get("upnp", True)) and not local,
            "enable_natpmp": bool(c.get("upnp", True)) and not local,
            "allow_multiple_connections_per_ip": local,
            "close_redundant_connections": False,
            "alert_mask": ALERTS,
        })

    def stage_path(self, job):
        return os.path.join(self.state_dir, "stage", "%d" % job.number)

    def resume_path(self, job):
        return os.path.join(self.state_dir, "%d.resume" % job.number)

    def add(self, number, order):
        job = Job(number, order)
        try:
            atp = self.params(job, order)
        except Exception as e:
            say({"ev": "error", "id": number, "code": "source", "detail": str(e)})
            return
        job.final = order["dir"]
        stage = self.stage_path(job)
        if not job.started_from_resume or os.path.normpath(atp.save_path or "") == stage:
            os.makedirs(stage, mode=0o700, exist_ok=True)
            atp.save_path = stage
        atp.storage_mode = ALLOCATE if order.get("allocate") else SPARSE
        flags = atp.flags
        flags &= ~lt.torrent_flags.auto_managed
        flags &= ~lt.torrent_flags.paused
        flags |= lt.torrent_flags.duplicate_is_error
        if order.get("sequential"):
            flags |= lt.torrent_flags.sequential_download
        atp.flags = flags
        extra = [t for t in order.get("trackers") or [] if t]
        private = atp.ti is not None and atp.ti.priv()
        if extra and not private:
            job.own_trackers = list(atp.trackers)
            atp.trackers = list(atp.trackers) + [t for t in extra if t not in atp.trackers]
        for peer in order.get("peers") or []:
            host, _, port = peer.rpartition(":")
            atp.peers = list(atp.peers) + [(host.strip("[]"), int(port))]
        job.peers = list(atp.peers)
        if not job.started_from_resume:
            atp.flags |= lt.torrent_flags.default_dont_download
        wanted = atp.ti.info_hashes() if atp.ti is not None else atp.info_hashes
        with self.lock:
            twin = any(j.handle is not None and j.handle.is_valid() and j.handle.info_hashes() == wanted for j in self.jobs.values())
        if twin:
            say({"ev": "error", "id": number, "code": "twice", "detail": "the same torrent is in the list"})
            return
        try:
            job.handle = self.ses.add_torrent(atp)
        except Exception as e:
            say({"ev": "error", "id": number, "code": "source", "detail": str(e)})
            return
        with self.lock:
            self.jobs[number] = job
        if job.handle.status().has_metadata:
            self.metadata(job)

    def params(self, job, order):
        job.started_from_resume = False
        path = self.resume_path(job)
        if os.path.isfile(path):
            with open(path, "rb") as f:
                atp = lt.read_resume_data(f.read())
            if atp.ti is not None or str(atp.info_hashes.v1) or order.get("magnet"):
                job.started_from_resume = True
                if order.get("magnet"):
                    given = lt.parse_magnet_uri(order["magnet"])
                    atp.peers = list(atp.peers) + [p for p in given.peers if p not in atp.peers]
                    atp.trackers = list(atp.trackers) + [t for t in given.trackers if t not in atp.trackers]
                return atp
        if order.get("magnet"):
            atp = lt.parse_magnet_uri(order["magnet"])
            atp.name = atp.name or ""
            return atp
        atp = lt.add_torrent_params()
        atp.ti = lt.torrent_info(order["file"])
        return atp

    def metadata(self, job):
        if job.meta_sent:
            return
        h = job.handle
        ti = h.torrent_file()
        if ti is None:
            return
        job.meta_sent = True
        if ti.priv() and job.own_trackers is not None:
            h.replace_trackers([lt.announce_entry(u) for u in job.own_trackers])
        files = ti.layout()
        listed = []
        for i in range(files.num_files()):
            flags = files.file_flags(i)
            listed.append({
                "path": files.file_path(i),
                "size": files.file_size(i),
                "pad": bool(flags & lt.file_storage.flag_pad_file),
                "link": bool(flags & lt.file_storage.flag_symlink),
            })
        hashes = ti.info_hashes()
        say({
            "ev": "meta", "id": job.number, "name": ti.name(), "files": listed,
            "v1": hex_of(hashes.v1), "v2": hex_of(hashes.v2),
            "comment": ti.comment(), "creator": ti.creator(), "created": ti.creation_date(),
            "private": ti.priv(), "pieces": ti.num_pieces(), "piece": ti.piece_length(),
            "size": ti.total_size(),
        })

    def keep(self, number, path):
        h = self.find(number)
        ti = h.torrent_file() if h is not None else None
        if ti is None or os.path.exists(path):
            return
        try:
            atp = lt.add_torrent_params()
            atp.ti = ti
            write_file(path, lt.bencode(lt.write_torrent_file(atp, ALLOW_MISSING_PIECE_LAYER)), replace=False)
            say({"ev": "kept", "id": number})
        except Exception as e:
            say({"ev": "error", "id": number, "code": "keep", "detail": str(e)})

    def start(self, number, order):
        job = self.jobs.get(number)
        if job is None or job.handle is None:
            return
        h = job.handle
        if self.stale(job):
            self.renew(job, order)
            return
        want = order.get("want") or []
        count = h.torrent_file().num_files()
        priorities = [4 if i < len(want) and want[i] else 0 for i in range(count)]
        renames = order.get("rename") or {}
        settled = os.path.normpath(h.status().save_path) == os.path.normpath(job.final)
        job.settled = job.settled or settled
        if settled and renames:
            h.move_storage(self.stage_path(job), lt.move_flags_t.reset_save_path_unchecked)
        for index, path in renames.items():
            h.rename_file(int(index), path)
        if not settled:
            h.move_storage(job.final, lt.move_flags_t.fail_if_exist)
        elif renames:
            h.move_storage(job.final, lt.move_flags_t.reset_save_path_unchecked)
        h.prioritize_files(priorities)
        job.started = True
        job.finished = False
        job.flushing = None
        h.resume()
        for peer in job.peers:
            try:
                h.connect_peer(peer)
            except Exception as e:
                say({"ev": "error", "id": number, "code": "peer", "detail": str(e)})
        h.force_reannounce()
        if self.config.get("dht", True):
            h.force_dht_announce()

    def stale(self, job):
        if job.started or job.started_from_resume or job.renewing is not None:
            return False
        s = job.handle.status()
        return s.is_finished and s.num_peers == 0

    def renew(self, job, order):
        h = job.handle
        s = h.status()
        atp = lt.add_torrent_params()
        atp.ti = h.torrent_file()
        atp.save_path = s.save_path
        atp.storage_mode = ALLOCATE if job.order.get("allocate") else SPARSE
        atp.flags = h.flags() & ~lt.torrent_flags.paused & ~lt.torrent_flags.auto_managed | lt.torrent_flags.duplicate_is_error
        atp.trackers = [t["url"] for t in h.trackers()]
        atp.peers = list(job.peers)
        atp.file_priorities = [0] * atp.ti.num_files()
        job.renewing = (atp, order, atp.ti.info_hashes())
        self.ses.remove_torrent(h)

    def renewed(self, a):
        hashes = getattr(a, "info_hashes", None)
        for job in list(self.jobs.values()):
            if job.renewing is None or hashes is None or job.renewing[2] != hashes:
                continue
            atp, order, _ = job.renewing
            try:
                job.handle = self.ses.add_torrent(atp)
            except Exception as e:
                job.renewing = None
                say({"ev": "error", "id": job.number, "code": "source", "detail": str(e)})
                return
            self.start(job.number, order)
            job.renewing = None
            return

    def find(self, number):
        job = self.jobs.get(number)
        return job.handle if job and job.handle and job.renewing is None else None

    def save(self, number):
        h = self.find(number)
        if h is not None and h.need_save_resume_data():
            h.save_resume_data(lt.save_resume_flags_t.save_info_dict)

    def write_resume(self, job, params):
        if job.settled and os.path.normpath(params.save_path) == os.path.normpath(self.stage_path(job)):
            params.save_path = job.final
        write_file(self.resume_path(job), lt.write_resume_data_buf(params))

    def unload(self, number):
        job = self.jobs.get(number)
        if job is not None and job.renewing is not None:
            with self.lock:
                self.jobs.pop(number, None)
            job = None
        if job is None or job.handle is None:
            say({"ev": "unloaded", "id": number})
            return
        job.unloading = True
        job.handle.pause()
        job.handle.save_resume_data(lt.save_resume_flags_t.save_info_dict)

    def forget(self, job):
        with self.lock:
            self.jobs.pop(job.number, None)
        self.ses.remove_torrent(job.handle)
        say({"ev": "unloaded", "id": job.number})

    def unstage(self, job):
        stage = self.stage_path(job)
        for root, dirs, _ in os.walk(stage, topdown=False):
            for d in dirs:
                try:
                    os.rmdir(os.path.join(root, d))
                except OSError:
                    pass
        try:
            os.rmdir(stage)
        except OSError:
            pass

    def drop(self, number):
        with self.lock:
            job = self.jobs.pop(number, None)
        if job:
            self.unstage(job)
        if job and job.handle and job.renewing is None:
            self.ses.remove_torrent(job.handle)
        path = os.path.join(self.state_dir, "%d.resume" % number)
        if os.path.exists(path):
            os.remove(path)

    def stat(self, job):
        s = job.handle.status()
        if not s.has_metadata:
            waited = time.monotonic() - job.added
            limit = int(job.order.get("meta_timeout", 60))
            if waited > limit:
                say({"ev": "error", "id": job.number, "code": "meta_timeout", "detail": str(limit)})
                job.handle.pause()
                return None
        return {
            "id": job.number, "state": str(s.state).split(".")[-1], "paused": bool(s.flags & lt.torrent_flags.paused),
            "got": s.total_wanted_done, "want": s.total_wanted, "rate": s.download_payload_rate,
            "up_rate": s.upload_payload_rate, "uploaded": s.all_time_upload, "downloaded": s.all_time_download,
            "peers": s.num_peers - s.num_seeds, "seeds": s.num_seeds,
            "total_peers": max(-1, s.num_incomplete), "total_seeds": max(-1, s.num_complete),
            "copies": round(s.distributed_copies, 3), "seeding": s.is_seeding,
            "seeded": int(s.seeding_duration.total_seconds()),
            "next_announce": int(s.next_announce.total_seconds()),
            "files": job.handle.file_progress(flags=lt.torrent_handle.piece_granularity) if s.has_metadata else [],
        }

    def detail(self, number):
        h = self.find(number)
        if h is None:
            say({"ev": "detail", "id": number, "trackers": [], "peers": []})
            return
        trackers = []
        for t in h.trackers():
            seeds = leeches = peers = -1
            working = False
            message = ""
            for ep in t.get("endpoints", []):
                for info in ep.get("info_hashes", []):
                    seeds = max(seeds, info.get("scrape_complete", -1))
                    leeches = max(leeches, info.get("scrape_incomplete", -1))
                    peers = max(peers, info.get("scrape_downloaded", -1))
                    working = working or info.get("fails", 0) == 0 and info.get("start_sent", False)
                    message = message or str(info.get("message", ""))
            trackers.append({"url": t["url"], "tier": t.get("tier", 0), "working": working,
                             "updating": bool(t.get("updating", False)), "verified": bool(t.get("verified", False)),
                             "message": message, "seeds": seeds, "leeches": leeches, "peers": peers})
        peers = []
        for p in h.get_peer_info():
            host, port = p.ip
            peers.append({"host": host, "port": port, "client": p.client.decode("utf-8", "replace") if isinstance(p.client, bytes) else str(p.client),
                          "down": p.payload_down_speed, "up": p.payload_up_speed, "progress": round(p.progress, 4),
                          "seed": bool(p.flags & lt.peer_info.seed)})
        s = h.status()
        nxt = s.next_announce
        health = {"copies": round(max(0.0, s.distributed_copies), 3), "next": int(nxt.total_seconds()) if hasattr(nxt, "total_seconds") else int(nxt),
                  "down": s.all_time_download, "up": s.all_time_upload, "seeds": s.num_seeds, "peers": s.num_peers - s.num_seeds,
                  "swarmSeeds": max(-1, s.num_complete), "swarmPeers": max(-1, s.num_incomplete)}
        say({"ev": "detail", "id": number, "trackers": trackers, "peers": peers, "health": health})

    def alerts(self):
        for a in self.ses.pop_alerts():
            number = self.number_of(a)
            if isinstance(a, lt.metadata_received_alert):
                job = self.jobs.get(number)
                if job:
                    self.metadata(job)
            elif isinstance(a, lt.add_torrent_alert) and a.error.value():
                say({"ev": "error", "id": number, "code": "source", "detail": a.error.message()})
            elif isinstance(a, lt.save_resume_data_alert):
                job = self.jobs.get(number)
                if job:
                    self.write_resume(job, a.params)
                    say({"ev": "saved", "id": number})
                    if job.unloading:
                        self.forget(job)
            elif isinstance(a, lt.save_resume_data_failed_alert):
                job = self.jobs.get(number)
                if job and job.unloading:
                    self.forget(job)
            elif isinstance(a, (lt.file_error_alert, lt.torrent_error_alert)):
                say({"ev": "error", "id": number, "code": "storage", "detail": a.message()})
            elif isinstance(a, lt.cache_flushed_alert):
                job = self.jobs.get(number)
                if job and job.flushing is not None and self.complete(job):
                    self.finish(job)
            elif isinstance(a, lt.storage_moved_alert):
                job = self.jobs.get(number)
                if job:
                    self.unstage(job)
            elif isinstance(a, lt.storage_moved_failed_alert):
                say({"ev": "error", "id": number, "code": "storage", "detail": a.message()})
            elif isinstance(a, lt.torrent_removed_alert):
                self.renewed(a)
            elif isinstance(a, lt.metadata_failed_alert):
                say({"ev": "error", "id": number, "code": "source", "detail": a.message()})

    def finish(self, job):
        job.finished = True
        job.flushing = None
        say({"ev": "finished", "id": job.number})
        self.save(job.number)

    def complete(self, job):
        s = job.handle.status()
        ready = s.state in (lt.torrent_status.states.finished, lt.torrent_status.states.seeding)
        return ready and s.total_wanted > 0 and s.total_wanted_done >= s.total_wanted

    def number_of(self, a):
        h = getattr(a, "handle", None)
        if h is None:
            return 0
        with self.lock:
            for number, job in self.jobs.items():
                if job.handle is not None and job.handle == h:
                    return number
        return 0

    def tick(self):
        stats = []
        with self.lock:
            jobs = list(self.jobs.values())
        for job in jobs:
            if job.renewing is None and job.handle is not None and job.handle.is_valid():
                s = self.stat(job)
                if s is not None:
                    stats.append(s)
                if job.started and not job.finished:
                    if not self.complete(job):
                        job.flushing = None
                    elif job.flushing is None or time.monotonic() - job.flushing > FLUSH_AGAIN:
                        job.flushing = time.monotonic()
                        job.handle.flush_cache()
        if stats:
            say({"ev": "stats", "jobs": stats})

    def close(self):
        for number in list(self.jobs):
            h = self.find(number)
            if h is not None:
                h.pause()
                h.save_resume_data(lt.save_resume_flags_t.save_info_dict)
        deadline = time.monotonic() + 5
        waiting = {n for n, j in self.jobs.items() if j.handle is not None}
        while waiting and time.monotonic() < deadline:
            self.ses.wait_for_alert(200)
            for a in self.ses.pop_alerts():
                if isinstance(a, lt.save_resume_data_alert):
                    number = self.number_of(a)
                    job = self.jobs.get(number)
                    if job:
                        self.write_resume(job, a.params)
                    waiting.discard(number)
                elif isinstance(a, lt.save_resume_data_failed_alert):
                    waiting.discard(self.number_of(a))
        try:
            state = self.ses.session_state(lt.save_state_flags_t.save_dht_state)
            write_file(os.path.join(self.state_dir, "dht.state"),
                       lt.write_session_params_buf(state, lt.save_state_flags_t.save_dht_state))
        except Exception:
            pass


def obey(ses, order):
    op = order.get("op")
    number = int(order.get("id", 0))
    if op == "config":
        ses.settings(order)
    elif op == "add":
        ses.add(number, order)
    elif op == "start":
        ses.start(number, order)
    elif op == "pause":
        h = ses.find(number)
        if h is not None:
            h.pause()
            ses.save(number)
    elif op == "resume":
        h = ses.find(number)
        if h is not None:
            h.resume()
    elif op == "sequential":
        h = ses.find(number)
        if h is not None:
            if order.get("on"):
                h.set_flags(lt.torrent_flags.sequential_download)
            else:
                h.unset_flags(lt.torrent_flags.sequential_download)
    elif op == "want":
        ses.start(number, order)
    elif op == "save":
        ses.save(number)
    elif op == "keep":
        ses.keep(number, order["path"])
    elif op == "unload":
        ses.unload(number)
    elif op == "drop":
        ses.drop(number)
    elif op == "detail":
        ses.detail(number)
    elif op == "quit":
        return False
    return True


def main():
    state_dir = sys.argv[1]
    os.makedirs(state_dir, mode=0o700, exist_ok=True)
    ses = Session(state_dir)
    orders = []
    cond = threading.Condition()
    done = threading.Event()

    def read():
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            try:
                order = json.loads(line)
            except ValueError:
                continue
            with cond:
                orders.append(order)
                cond.notify()
        done.set()

    threading.Thread(target=read, daemon=True).start()
    ses.settings({})
    say({"ev": "ready", "version": lt.__version__, "port": ses.ses.listen_port()})
    last = 0.0
    running = True
    while running:
        with cond:
            pending, orders[:] = orders[:], []
        for order in pending:
            try:
                running = obey(ses, order) and running
            except Exception as e:
                say({"ev": "error", "id": int(order.get("id", 0) or 0), "code": "order", "detail": str(e)})
        if done.is_set() and not orders:
            running = False
        ses.ses.wait_for_alert(100)
        ses.alerts()
        now = time.monotonic()
        if now - last >= 1:
            last = now
            ses.tick()
    ses.close()
    say({"ev": "closed"})


if __name__ == "__main__":
    main()
