import hashlib
import json
import os
import sys
import time

import libtorrent as lt

root = sys.argv[1]
rate = int(sys.argv[2])
big = int(sys.argv[3])
src = os.path.join(root, "src", "gói")
os.makedirs(os.path.join(src, "sub"))
files = {}
for name, size in (("a.bin", big), ("sub/b.bin", 1 << 20), ("sub/c.txt", 7)):
    data = os.urandom(size)
    with open(os.path.join(src, name), "wb") as f:
        f.write(data)
    files["gói/" + name] = hashlib.sha256(data).hexdigest()
paths = []
for dp, _, names in os.walk(src):
    for n in names:
        full = os.path.join(dp, n)
        paths.append(lt.create_file_entry(os.path.relpath(full, os.path.dirname(src)), os.path.getsize(full)))
ct = lt.create_torrent(sorted(paths, key=lambda e: e.filename), 1 << 16, lt.create_torrent.v1_only)
ct.set_comment("ghi chú")
ct.set_creator("seed")
lt.set_piece_hashes(ct, os.path.dirname(src))
tfile = os.path.join(root, "t.torrent")
with open(tfile, "wb") as f:
    f.write(lt.bencode(ct.generate()))
ti = lt.torrent_info(tfile)
ses = lt.session({"listen_interfaces": "127.0.0.1:0", "enable_dht": False, "enable_lsd": False, "enable_upnp": False,
                  "enable_natpmp": False, "allow_multiple_connections_per_ip": True, "upload_rate_limit": rate})
local = ses.get_peer_class(lt.session.local_peer_class_id)
local["upload_limit"] = rate
ses.set_peer_class(lt.session.local_peer_class_id, local)
atp = lt.add_torrent_params()
atp.ti = ti
atp.save_path = os.path.dirname(src)
handle = ses.add_torrent(atp)
while ses.listen_port() == 0 or not handle.status().is_seeding:
    time.sleep(0.05)
print(json.dumps({"port": ses.listen_port(), "torrent": tfile, "v1": str(ti.info_hashes().v1), "files": files}), flush=True)
sys.stdin.read()
