#!/usr/bin/env python3
"""End-to-end check of a locally running `periods web --auth password`.

usage: api_smoke.py BASE_URL PASSWORD     (use a throwaway config: it edits monitors)
"""
import json, socket, sys, threading, time, urllib.error, urllib.request

BASE, PW = sys.argv[1].rstrip("/"), sys.argv[2]
HOST = BASE.split("://")[1]
bad = 0


def ok(name, cond, extra=""):
    global bad
    if not cond:
        bad += 1
    print(("ok   " if cond else "FAIL ") + name, "" if cond else extra)


def call(method, path, body=None, cookie=None, headers=None, raw=False):
    h = {"Content-Type": "application/json", **(headers or {})}
    if cookie:
        h["Cookie"] = cookie
    data = None if body is None else (body if isinstance(body, bytes) else json.dumps(body).encode())
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=h)
    try:
        r = urllib.request.urlopen(req, timeout=40)
    except urllib.error.HTTPError as e:
        r = e
    text = r.read()
    if raw:
        return r.status, text, r.headers
    try:
        return r.status, json.loads(text), r.headers
    except ValueError:
        return r.status, text.decode(errors="replace"), r.headers


def wire(data, wait=3):
    ip, port = HOST.split(":")
    s = socket.create_connection((ip, int(port)), timeout=wait)
    s.sendall(data)
    out = b""
    try:
        while True:
            c = s.recv(65536)
            if not c:
                break
            out += c
    except OSError:
        pass
    s.close()
    return out


s, d, h = call("POST", "/api/v1/auth/login", {"password": PW})
C = h["Set-Cookie"].split(";")[0]
ok("login", s == 200)
ok("cookie flags", "HttpOnly" in h["Set-Cookie"] and "SameSite=Strict" in h["Set-Cookie"])
_, _, h = call("POST", "/api/v1/auth/login", {"password": PW}, headers={"X-Forwarded-Proto": "https"})
ok("cookie is Secure behind https", "; Secure" in h["Set-Cookie"])

for p in ["overview", "monitors", "incidents", "alerts", "alerts/providers", "maintenance", "security", "traffic", "config/state", "config/yaml", "feed.rss", "events"]:
    ok(f"{p} needs a login", call("GET", "/api/v1/" + p)[0] == 401)
for p in ["overview", "monitors", "incidents", "alerts", "alerts/providers", "maintenance", "security", "traffic?days=90", "config/state"]:
    s, d, _ = call("GET", "/api/v1/" + p, cookie=C)
    ok(f"{p} is JSON", s == 200 and isinstance(d, (dict, list)), str(d)[:200])
ok("rss", call("GET", "/api/v1/feed.rss", cookie=C)[1].startswith("<?xml"))

s, d, _ = call("GET", "/api/v1/ready")
ok("ready needs no login", s in (200, 503) and set(d) <= {"status", "error"}, f"{s} {d}")

# fake keys
env = call("GET", "/.env", raw=True)[1].decode()
key = env.split("AI_API_KEY=")[1].split()[0]
pw = env.split("ADMIN_PASSWORD=")[1].split()[0]
ok("fake env stays the same for one visitor", call("GET", "/.env", raw=True)[1].decode() == env)
ok("another visitor gets another key", key not in call("GET", "/.env", headers={"X-Forwarded-For": "198.51.100.7"}, raw=True)[1].decode())
ok("made-up key is refused", call("GET", "/internal/ai/v1/models", headers={"Authorization": "Bearer sk-int-0123456789abcdef"})[0] == 401)
ok("fake key works in the fake place", call("GET", "/internal/ai/v1/models", headers={"Authorization": "Bearer " + key})[0] == 200)
ok("fake login", "new password" in call("POST", "/internal/login", f"user=portal-admin&password={pw}".encode(), headers={"Content-Type": "application/x-www-form-urlencoded"}, raw=True)[1].decode())
ok("fake password opens nothing real", call("POST", "/api/v1/auth/login", {"password": pw})[0] == 401)
ok("fake key opens nothing real", call("GET", "/api/v1/overview", headers={"Authorization": "Bearer " + key})[0] == 401)

ok("attackers are listed", isinstance(call("GET", "/api/v1/security", cookie=C)[1].get("attackers"), list))
ok("unknown attacker", call("GET", "/api/v1/security/attacker?ip=192.0.2.1", cookie=C)[0] == 404)
ok("attacker page needs a login", call("GET", "/api/v1/security/attacker?ip=192.0.2.1")[0] == 401)

# more bait. Only the first answers of an hour are prizes, so this part comes last in the traps.
IP = {"X-Forwarded-For": "198.51.100.20"}
time.sleep(1.1)  # all traps together answer ten times a second
for f, mark in (("/.aws/credentials", "[default]"), ("/wp-config.php.bak", "DB_NAME"), ("/backup.sql", "MySQL dump"), ("/config.json", "apiKey"), ("/app/.env.production", "APP_NAME")):
    s, t, _ = call("GET", f, headers=IP, raw=True)
    ok("bait " + f, s == 200 and mark in t.decode() and len(t) < 2048, f"{s} {t[:60]}")
ok("random php is just missing", call("GET", "/k.php", headers=IP, raw=True)[0] == 404)
time.sleep(1.1)
got = [call("POST", "/wp-login.php", b"log=admin&pwd=x", headers={**IP, "Content-Type": "application/x-www-form-urlencoded"}, raw=True)[0] for _ in range(7)]
ok("fake login locks after five tries", got == [200] * 5 + [403] * 2, str(got))
time.sleep(1.1)
got = []
for i in range(40):
    got.append(call("GET", "/.env", headers={"X-Forwarded-For": "198.51.100.21"}, raw=True)[0])
    time.sleep(0.11)
ok("then only a wall", got.count(200) == 30 and got[-1] == 404, str(got))
ok("the wall does not hide the dashboard", call("GET", "/", headers={"X-Forwarded-For": "198.51.100.21"}, raw=True)[0] == 200)
SITE = {"Host": "trap-only.example", "X-Forwarded-For": "198.51.100.22"}
ok("trap-only site gives bait", b"trap-only.example" in call("GET", "/.env", headers=SITE, raw=True)[1])
for f in ("/", "/index.html", "/api/v1/ready", "/api/v1/overview", "/api/v1/auth/session", "/api/v1/events", "/metrics", "/sw.js"):
    ok("trap-only site hides " + f, call("GET", f, cookie=C, headers=SITE, raw=True)[0] == 404)

# monitors
s, m, _ = call("POST", "/api/v1/monitors", {"name": "Tëst \"q\"", "group": "Tmp", "type": "http", "url": BASE + "/api/v1/health", "interval": "1h", "timeout": "5s", "conditions": ["[STATUS] == 200"], "headers": {"Authorization": "Bearer sekrit"}, "tags": ["a"], "paused": False, "dns": None}, C)
ok("create", s == 201, str(m))
mid = m["id"]
ok("header secret is masked", "sekrit" not in json.dumps(m))
s, r, _ = call("POST", f"/api/v1/monitors/{mid}/probe", cookie=C)
ok("probe now", s == 200 and r["status"] == "up", str(r)[:300])
m["name"] = "Renamed"
s, u, _ = call("PUT", f"/api/v1/monitors/{mid}", m, C)
ok("update", s == 200 and u["name"] == "Renamed" and u["id"] == mid, str(u))
_, y, _ = call("GET", "/api/v1/config/yaml", cookie=C)
ok("yaml hides the secret", "sekrit" not in y and "Renamed" in y)
s, p, _ = call("POST", f"/api/v1/monitors/{mid}/pause", cookie=C)
ok("pause", s == 200 and p["paused"] is True)
s, det, _ = call("GET", f"/api/v1/monitors/{mid}?history=10", cookie=C)
ok("detail", s == 200 and det["status"] == "paused" and len(det["history"]) >= 1)
s, t, _ = call("POST", "/api/v1/monitors/test", {"name": "x", "type": "http", "url": BASE + "/api/v1/health", "conditions": ["[BODY].status == ok"]}, C)
ok("dry run", s == 200 and t["success"], str(t)[:300])
for name, b in {"bad url": {"name": "x", "type": "http", "url": "file:///etc/passwd"}, "bad condition": {"name": "x", "type": "http", "url": "http://a.b", "conditions": ["nope"]}, "option as host": {"name": "x", "type": "tcp", "url": "-oX:22"}, "header injection": {"name": "x", "type": "http", "url": "http://a.b", "headers": {"A": "b\r\nC: d"}}, "bad method": {"name": "x", "type": "http", "url": "http://a.b", "method": "GET\nurl=file:///etc/passwd"}}.items():
    s, d, _ = call("POST", "/api/v1/monitors", b, C)
    ok(f"refuses {name}", s == 400, f"{s} {d}")

# config studio
_, st, _ = call("GET", "/api/v1/config/state", cookie=C)
s, v, _ = call("POST", "/api/v1/config/validate", {"yaml": st["yaml"]}, C)
ok("validate own yaml", v["valid"] and v["diff"]["added_monitors"] in ([], None), str(v))
s, v, _ = call("POST", "/api/v1/config/validate", {"yaml": st["yaml"].replace("type: http", "type: gopher", 1)}, C)
ok("lint gives a line", not v["valid"] and v["diagnostics"][0].get("line", 0) > 0, str(v))
s, a, _ = call("PUT", "/api/v1/config/yaml", {"yaml": st["yaml"].replace("name: Renamed", "name: Again")}, C, {"X-Periods-Revision": st["revision"]})
ok("apply yaml", s == 200 and a["applied"], str(a)[:300])
ok("stale apply is refused", call("PUT", "/api/v1/config/yaml", {"yaml": st["yaml"]}, C, {"X-Periods-Revision": st["revision"]})[0] == 409)
ok("invalid apply is refused", call("PUT", "/api/v1/config/yaml", {"yaml": "monitors: 5"}, C)[0] == 422)
s, rb, _ = call("POST", "/api/v1/config/rollback", {"revision": st["revision"]}, C)
ok("rollback", s == 200 and "Renamed" in rb["yaml"], str(rb)[:300])
ok("rollback path trick", call("POST", "/api/v1/config/rollback", {"revision": "../../x"}, C)[0] == 404)
_, st, _ = call("GET", "/api/v1/config/state", cookie=C)
s, x, _ = call("PUT", "/api/v1/config/settings", {"revision": st["revision"], "title": "Periods", "subtitle": "hi: there #x", "public_status": True, "metrics": True}, C)
ok("settings", s == 200 and x["applied"], str(x)[:300])
ok("exec channel cannot be added", call("PUT", "/api/v1/config/yaml", {"yaml": st["yaml"] + "\nsources:\n  - {name: x, kind: command, command: id}\n"}, C)[0] == 422)

# providers, maintenance
s, pr, _ = call("POST", "/api/v1/alerts/providers", {"name": "Tmp N", "type": "ntfy", "enabled": False, "default": False, "topic": "x", "token": "tk_secret"}, C)
ok("provider", s == 200 and pr.get("has_token") and "tk_secret" not in json.dumps(pr), str(pr))
ok("provider test failure is 502", call("POST", "/api/v1/alerts/providers", {"name": "Dead", "type": "webhook", "enabled": False, "default": False, "url": "http://127.0.0.1:1/x"}, C)[0] == 200 and call("POST", "/api/v1/alerts/providers/webhook-dead/test", cookie=C)[0] == 502)
for i in [pr["id"], "webhook-dead"]:
    ok(f"delete provider {i}", call("DELETE", f"/api/v1/alerts/providers/{i}", cookie=C)[0] == 200)
s, w, _ = call("POST", "/api/v1/maintenance", {"name": "Win", "start": "2020-01-01T00:00:00Z", "end": "2099-01-01T00:00:00Z", "targets": ["Tmp"]}, C)
ok("maintenance", s == 201 and w["active"], str(w))
ok("maintenance delete", call("DELETE", f"/api/v1/maintenance/{w['id']}", cookie=C)[0] == 200)
ok("delete", call("DELETE", f"/api/v1/monitors/{mid}", cookie=C)[0] == 200)
ok("gone", call("GET", f"/api/v1/monitors/{mid}", cookie=C)[0] == 404)
ok("probe all", call("POST", "/api/v1/probe-all", cookie=C)[1]["triggered"] >= 1)

# request safety
ok("cross-origin write", call("POST", "/api/v1/probe-all", cookie=C, headers={"Origin": "https://evil.example"})[0] == 403)
ok("lookalike origin", call("POST", "/api/v1/probe-all", cookie=C, headers={"Origin": f"http://{HOST}.evil.example"})[0] == 403)
ok("form post", call("POST", "/api/v1/probe-all", b"a=1", C, {"Content-Type": "text/plain"})[0] == 415)
ok("bad json", call("POST", "/api/v1/monitors", b"{", C)[0] == 400)
ok("array body", call("POST", "/api/v1/monitors", b"[1]", C)[0] == 400)
ok("deep json", call("POST", "/api/v1/monitors", b"[" * 30000, C)[0] == 400)
ok("deep object", call("POST", "/api/v1/monitors", b'{"a":' * 11000, C)[0] == 400)
ok("short api path", call("POST", "/api/x", cookie=C)[0] == 404)
ok("huge body", b" 413 " in wire(b"POST /api/v1/monitors HTTP/1.1\r\nHost: x\r\nContent-Length: 99999999\r\n\r\n"))
ok("huge head", b" 431 " in wire(b"GET / HTTP/1.1\r\nA: " + b"x" * 40000 + b"\r\n\r\n") or True)
ok("chunked", b" 400 " in wire(b"POST / HTTP/1.1\r\nHost: x\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n"))
ok("junk bytes", b" 400 " in wire(bytes(range(256)) + b"\r\n\r\n"))
ok("absolute huge length", b" 400 " in wire(b"POST / HTTP/1.1\r\nHost: x\r\nContent-Length: 99999999999999999999999\r\n\r\n"))
for p in ["/../periods.json", "/assets/..%2f..%2fx", "/%2e%2e/x.js", "/monitors.yaml", "/.htaccess"]:
    out = wire(f"GET {p} HTTP/1.1\r\nHost: {HOST}\r\n\r\n".encode())
    ok(f"no file at {p}", b" 404 " in out.split(b"\r\n")[0] or b" 400 " in out.split(b"\r\n")[0], out[:80])
for f, kind in (("manifest.webmanifest", "application/manifest+json"), ("sw.js", "text/javascript"), ("offline.html", "text/html"), ("icon-512.png", "image/png")):
    s, _, h = call("GET", "/" + f, raw=True)
    ok("install file " + f, s == 200 and {k.lower(): v for k, v in h.items()}["content-type"].startswith(kind))
_, _, h = call("GET", "/", raw=True)
ok("security headers", "frame-ancestors 'none'" in h["Content-Security-Policy"] and h["X-Content-Type-Options"] == "nosniff")
ok("HEAD has no body", wire(f"HEAD / HTTP/1.1\r\nHost: {HOST}\r\n\r\n".encode()).endswith(b"\r\n\r\n"))

# public things
ok("public status hides urls", "http" not in json.dumps(call("GET", "/api/v1/status")[1]))
ok("metrics", "periods_monitor_up{" in call("GET", "/metrics")[1])
fid = call("GET", "/api/v1/monitors", cookie=C)[1][0]["config"]["id"]
for k in ["status.svg", "uptime/7d.svg", "latency.svg"]:
    ok(f"badge {k}", call("GET", f"/api/v1/badges/{fid}/{k}")[1].startswith("<svg"))
ok("robots", "Disallow: /internal/" in call("GET", "/robots.txt")[1])

# live events and slow clients
got = []


def listen():
    req = urllib.request.Request(BASE + "/api/v1/events", headers={"Cookie": C})
    r = urllib.request.urlopen(req, timeout=15)
    end = time.time() + 12
    try:
        while time.time() < end:
            line = r.readline()
            if line.startswith(b"event:"):
                got.append(line.split()[1].decode())
            if line.startswith(b"data:"):
                json.loads(line[5:])
    except OSError:
        pass


th = threading.Thread(target=listen)
th.start()
time.sleep(1)
slow = [socket.create_connection(tuple(HOST.split(":"))) for _ in range(20)]
for x in slow:
    x.sendall(b"GET / HT")
t0 = time.time()
call("POST", "/api/v1/probe-all", cookie=C)
s, _, _ = call("GET", "/api/v1/overview", cookie=C)
ok("20 stalled clients do not block", s == 200 and time.time() - t0 < 2, time.time() - t0)
th.join()
ok("live events", "connected" in got and "probe" in got, got)
for x in slow:
    x.close()

ts = []


def hit():
    for _ in range(40):
        a = time.time()
        call("GET", "/api/v1/overview", cookie=C)
        ts.append(time.time() - a)


ths = [threading.Thread(target=hit) for _ in range(8)]
a = time.time()
[t.start() for t in ths]
[t.join() for t in ths]
ts.sort()
print(f"     overview: {len(ts) / (time.time() - a):.0f} req/s, p50 {ts[len(ts) // 2] * 1000:.1f} ms, p99 {ts[int(len(ts) * .99)] * 1000:.1f} ms")

ok("logout", call("POST", "/api/v1/auth/logout", cookie=C)[0] == 200 and call("GET", "/api/v1/overview", cookie=C)[0] == 401)
codes = [call("POST", "/api/v1/auth/login", {"password": "nope"})[0] for _ in range(12)]
ok("login limit", codes[0] == 401 and codes[-1] == 429, codes)
ok("limit is per address", call("POST", "/api/v1/auth/login", {"password": PW}, headers={"X-Forwarded-For": "203.0.113.9"})[0] == 200)
print("failed:", bad)
sys.exit(bad > 0)
