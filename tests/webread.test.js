// 4.7 LOW (R2#9): /web reads a page for the AI; it must not reach the machine itself or the LAN
// (a page that redirects to http://localhost:… would put a local service's answer in the chat)
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const script = path.join(__dirname, "../scripts/web-read.py");

test("web-read refuses loopback, private, link-local addresses (before connecting)", () => {
    for (const url of ["http://127.0.0.1:9/", "http://localhost:9/", "http://[::1]:9/", "http://192.168.1.1/",
                       "http://10.0.0.1/", "http://169.254.169.254/latest/", "http://0.0.0.0:9/", "file:///etc/passwd"]) {
        const r = spawnSync("python3", ["-I", script, url], { encoding: "utf8", timeout: 10000 });
        assert.equal(r.status, 3, url + " → " + r.stderr);
        assert.match(r.stderr, /blocked/, url);
        assert.equal(r.stdout, "", url);
    }
});

test("Ai.fetchWeb runs scripts/web-read.py (not an inline urlopen)", () => {
    const qml = require("node:fs").readFileSync(path.join(__dirname, "../services/Ai.qml"), "utf8");
    assert.doesNotMatch(qml, /urllib\.request\.urlopen/);
    assert.match(qml, /web-read\.py/);
});

// 4.7.11: the address checked must be the address connected to. A name answering a public IP to
// the check and 127.0.0.1 to the connection (DNS rebinding, TTL 0) must not reach the machine.
// harness: the first lookup of rebind.test answers a public IP, later ones 127.0.0.1 (a local server)
const rebindHarness = `
import importlib.util, socket, sys, threading
spec = importlib.util.spec_from_file_location("wr", sys.argv[1]); wr = importlib.util.module_from_spec(spec); spec.loader.exec_module(wr)
srv = socket.socket(); srv.bind(("127.0.0.1", 0)); srv.listen(4); port = srv.getsockname()[1]
def serve():
    while True:
        c, _ = srv.accept(); c.recv(4096); c.sendall(b"HTTP/1.0 200 OK\\r\\nContent-Type: text/plain\\r\\n\\r\\nLOCAL-SECRET"); c.close()
threading.Thread(target=serve, daemon=True).start()
real, calls = socket.getaddrinfo, [0]
def fake(host, *a, **k):
    if host != "rebind.test": return real(host, *a, **k)
    calls[0] += 1
    ip = "93.184.216.34" if calls[0] == 1 else "127.0.0.1"
    return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, port))]
socket.getaddrinfo = fake
sys.argv = ["web-read.py", "http://rebind.test:%d/" % port]
sys.exit(wr.main())
`;
const NO_PROXY_ENV = { http_proxy: "", HTTP_PROXY: "", https_proxy: "", HTTPS_PROXY: "", all_proxy: "", ALL_PROXY: "", no_proxy: "", NO_PROXY: "" };
function rebind(proxyEnv) {
    return spawnSync("python3", ["-I", "-c", rebindHarness, script], { encoding: "utf8", timeout: 15000, env: { ...process.env, ...NO_PROXY_ENV, ...proxyEnv } });
}

// every proxy setting under which the http:// request still goes out directly must keep the guard:
// none at all; only an https proxy (an http URL is not proxied by it); an http proxy that no_proxy skips
for (const [name, proxyEnv] of [["no proxy", {}],
                                ["only https_proxy set", { https_proxy: "http://127.0.0.1:1", HTTPS_PROXY: "http://127.0.0.1:1" }],
                                ["the host in no_proxy", { http_proxy: "http://127.0.0.1:1", no_proxy: "rebind.test" }],
                                ["no_proxy=*", { http_proxy: "http://127.0.0.1:1", no_proxy: "*" }]]) {
    test("web-read connects only to the addresses it checked (DNS rebinding) — " + name, () => {
        const r = rebind(proxyEnv);
        assert.doesNotMatch(r.stdout, /LOCAL-SECRET/, "reached 127.0.0.1 after the check");
        assert.equal(r.status, 3, r.stderr);
        assert.match(r.stderr, /blocked/);
    });
}

// a request that does go to a proxy connects to the proxy (often on this machine): not blocked
test("web-read through an http proxy on this machine: the proxy is reached, the page read", () => {
    const harness = `
import importlib.util, os, socket, sys, threading
spec = importlib.util.spec_from_file_location("wr", sys.argv[1]); wr = importlib.util.module_from_spec(spec); spec.loader.exec_module(wr)
srv = socket.socket(); srv.bind(("127.0.0.1", 0)); srv.listen(4); port = srv.getsockname()[1]
def serve():
    while True:
        c, _ = srv.accept(); c.recv(4096); c.sendall(b"HTTP/1.0 200 OK\\r\\nContent-Type: text/plain\\r\\n\\r\\nVIA-PROXY"); c.close()
threading.Thread(target=serve, daemon=True).start()
real = socket.getaddrinfo
socket.getaddrinfo = lambda host, *a, **k: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 80))] if host == "pub.test" else real(host, *a, **k)
os.environ["http_proxy"] = "http://127.0.0.1:%d" % port
sys.argv = ["web-read.py", "http://pub.test/"]
sys.exit(wr.main())
`;
    const r = spawnSync("python3", ["-I", "-c", harness, script], { encoding: "utf8", timeout: 15000, env: { ...process.env, ...NO_PROXY_ENV } });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /VIA-PROXY/);
});
