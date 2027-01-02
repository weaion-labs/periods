#!/usr/bin/env python3
"""Fills a folder with made-up data and, with --shoot, retakes the README screenshots.

usage: demo.py DIR                     then: PERIODS_WEB_PASSWORD=demo-demo periods web --config DIR/periods.json --auth password
       demo.py --shoot http://127.0.0.1:8787 docs/images     (needs playwright; password "demo-demo")

No check runs for a day after seeding, so the made-up sites are never contacted.
"""
import datetime, json, os, random, sys, time

UTC = datetime.timezone.utc
AGENTS = ["Googlebot", "GPTBot", "ClaudeBot", "Bingbot", "Perplexity", "Ahrefs", "Bytespider", "curl"]
# group, name, type, target, usual ms, daily hits
SITES = [
    ("Shops", "Candle Shop", "http", "https://candles.example.com", 84, 3900),
    ("Shops", "Checkout API", "http", "https://pay.example.com/health", 41, 2100),
    ("Shops", "Order Webhooks", "http", "https://hooks.example.com/ready", 63, 640),
    ("Personal", "Portfolio", "http", "https://hello.example.net", 58, 420),
    ("Personal", "Blog", "http", "https://blog.example.net", 72, 1350),
    ("Personal", "Photo Archive", "http", "https://photos.example.net", 610, 180),
    ("Infrastructure", "Postgres", "tcp", "db.example.org:5432", 3, 0),
    ("Infrastructure", "Mail TLS", "tls", "mail.example.org:993", 37, 0),
    ("Infrastructure", "DNS", "dns", "192.0.2.53", 11, 0),
    ("Infrastructure", "Live Updates", "ws", "wss://live.example.org/socket", 49, 0),
    ("Clients", "Bakery", "http", "https://bakery.example.org", 112, 760),
    ("Clients", "Dentist", "http", "https://dentist.example.org", 95, 310),
]
CONDS = {"http": "[STATUS] == 200", "tcp": "[CONNECTED] == true", "tls": "[CERTIFICATE_EXPIRATION] > 168h", "dns": "[DNS_RCODE] == NOERROR", "ws": "[CONNECTED] == true"}


def iso(t):
    return datetime.datetime.fromtimestamp(t, UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def put(path, data):
    os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)
    with open(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
        f.write(data if isinstance(data, str) else json.dumps(data))


def slug(s):
    return s.lower().replace(" ", "-")


def monitor(root, now, site):
    group, name, kind, target, ms, _ = site
    mid, slow = slug(f"{group} {name}"), ms > 500
    hist, lat = [], []
    for i in range(240):
        t = now - 20 - (239 - i) * 60
        d = max(2, int(random.gauss(ms, ms * 0.12)))
        if slow and i < 232:
            d = int(d * 0.55)
        late = slow and d > 500
        hist.append({"id": f"{int(t * 1000)}-{i:08x}", "timestamp": iso(t), "status": "degraded" if late else "up", "success": True, "status_code": 200 if kind == "http" else 0, "duration_ms": d, "protocol": "https" if kind == "http" else kind})
        lat.append(d)
    bad = {random.randint(20, 80) for _ in range(random.choice([0, 1, 2]))}
    days = [{"t": int(now // 86400) - 89 + i, "n": 1440, "ok": 1440 - (random.randint(4, 60) if i in bad else 0)} for i in range(90)]
    hours = [{"t": int(now // 3600) - 191 + i, "n": 60, "ok": 60} for i in range(192)]
    n, ok, s = sum(d["n"] for d in days), sum(d["ok"] for d in days), sorted(lat)
    month = days[-30:]
    pct = lambda a, b: round(a / b * 100, 2)
    stats = {"total_checks": n, "failed_checks": n - ok, "uptime_1h": 100.0, "uptime_24h": 100.0, "uptime_7d": 100.0, "uptime_30d": pct(sum(d["ok"] for d in month), sum(d["n"] for d in month)), "uptime_90d": pct(ok, n), "avg_latency_ms": round(sum(s) / len(s), 1), "min_latency_ms": s[0], "max_latency_ms": s[-1], "p50_latency_ms": s[120], "p95_latency_ms": s[228], "p99_latency_ms": s[237]}
    last = hist[-1]
    ms = last["duration_ms"]
    late = last["status"] == "degraded"
    conds = [{"condition": CONDS[kind], "success": True, "actual": {"http": "200", "dns": "NOERROR", "tls": "61.4d"}.get(kind, "true")}]
    if kind == "http":
        conds.append({"condition": "[RESPONSE_TIME] < 500", "success": not late, "actual": str(ms)})
    probe = {**last, "monitor_id": mid, "connected": True, "ip": "192.0.2.10", "condition_results": conds, "timing": {"dns_ms": ms // 10, "tcp_ms": ms // 6, "tls_ms": ms // 5 if kind in ("http", "tls", "ws") else 0, "ttfb_ms": ms // 3, "transfer_ms": ms // 12, "total_ms": ms}}
    secure = kind in ("http", "tls", "ws")
    if secure:
        probe["tls"] = {"version": "TLS1.3", "cipher_suite": "TLS_AES_128_GCM_SHA256", "issuer": "Let's Encrypt", "subject": target.split("//")[-1].split("/")[0].split(":")[0], "not_after": iso(now + 61.4 * 86400), "expiry_hours": 1473.6, "expiry_days": 61.4, "verified": True}
    meta = {"status": last["status"], "success": True, "ms": ms, "up24": 100.0, "avg": stats["avg_latency_ms"], "checks": n, "cert_days": 61.4 if secure else 0.0, "ts": last["timestamp"]}
    d = f"{root}/var/monitor/monitors/{mid}"
    put(f"{d}/history.jsonl", "".join(json.dumps(h) + "\n" for h in hist))
    put(f"{d}/roll.json", {"hours": hours, "days": days, "lat": lat, "recent": [int(now - 20 - i * 60) * 2 + 1 for i in range(59, -1, -1)]})
    put(f"{d}/view", "\n".join(json.dumps(x) for x in (meta, probe, hist[-48:], stats)))
    y = f"  - id: {mid}\n    name: {name}\n    group: {group}\n    type: {kind}\n    url: '{target}'\n    interval: 24h\n    timeout: 10s\n"
    if kind == "dns":
        y += "    dns:\n      query_name: example.org\n      query_type: A\n"
    return y + "    conditions:\n" + "".join(f"      - '{c['condition']}'\n" for c in conds)


def traffic(root, now):
    pages = ["/", "/products", "/about", "/contact", "/blog/first-post", "/cart", "/sitemap.xml", "/feed.xml"]
    for back in range(30):
        day, hosts = iso(now - back * 86400)[:10], {}
        for group, name, kind, target, _, hits in SITES:
            if not hits:
                continue
            h = int(hits * random.uniform(0.75, 1.2) * (0.7 if back == 0 else 1))
            ai, bots = int(h * random.uniform(0.05, 0.12)), int(h * random.uniform(0.2, 0.32))
            hosts[target.split("//")[1].split("/")[0]] = {"hits": h, "visitors": int(h * random.uniform(0.1, 0.18)), "bots": bots, "ai_bots": ai, "errors": random.choice([0, 0, 1, 3]), "red_flags": 0, "probes": random.randint(4, 60), "bytes": h * random.randint(9000, 30000), "paths": {p: max(1, int(h * 0.3 / (i + 1))) for i, p in enumerate(pages)}, "agents": {a: max(1, bots // (i + 2)) for i, a in enumerate(AGENTS)}}
        put(f"{root}/var/traffic/{day}.json", {"day": day, "hosts": hosts})
    rows = [("probe", "blog.example.net", "/.git/config", 57, 1, "Python script"), ("trap", "candles.example.com", "/.env", 23, 4, "Go script"), ("injection", "pay.example.com", "/health", 12, 1, "sqlmap"), ("probe", "bakery.example.org", "/wp-login.php", 9, 2, "zgrab"), ("probe", "hello.example.net", "/actuator/env", 4, 1, "Nuclei"), ("trap", "candles.example.com", "/wp-login.php", 2, 1, "curl")]
    names = [s[3].split("//")[1].split("/")[0] for s in SITES if s[5]]
    put(f"{root}/var/traffic/flags.json", [{"time": iso(now - 900 - i * 2900), "ip": f"203.0.113.{17 + i * 31}", "host": h, "path": p, "kind": k, "severity": "low", "detail": a, "red": False, "count": n, "hosts": [h] + [x for x in names if x != h][: c - 1]} for i, (k, h, p, n, c, a) in enumerate(rows)])


def security(root, now):
    case = lambda i, rule, sev, title, summary, steps, status="open", ip="", count=1, ago=3000: {"id": f"case-{i:016x}", "key": f"{rule}|{i}", "rule": rule, "ip": ip, "status": status, "severity": sev, "score": 80, "verdict": "review", "title": title, "summary": summary, "first_seen": iso(now - ago - 400), "last_seen": iso(now - ago), "count": count, "evidence": [f"{iso(now - ago)} {summary}"], "recommended_next_steps": steps}
    days = [{"day": iso(now - (29 - i) * 86400)[:10], "ssh_bots": random.randint(260, 1400), "honey": random.randint(0, 40), "traps": random.randint(0, 9), "logins": random.randint(0, 5)} for i in range(30)]
    put(f"{root}/var/state.json", {
        "cases": [
            case(1, "SSH_NEW_LOGIN", "high", "SSH login from a new address", "deploy logged in from 198.51.100.24", ["If this was you, resolve it.", "If not, remove the key and change the password."], ip="198.51.100.24"),
            case(2, "FAKE_KEY_USED", "high", "Someone used a stolen fake key", "Used at candles.example.com/internal/ai/v1/models. Taken from candles.example.com/.env by 203.0.113.48.", ["Nothing was lost, the key is fake.", "Someone is really trying to get in, so check that the recent SSH logins are yours."], ip="203.0.113.201", ago=3800),
            case(3, "WEB_SENSITIVE_EXPOSED", "critical", "A secret file is readable on the web", "blog.example.net/.env answered 200 with 412 bytes", ["Change every secret that was in the file."], status="resolved", ago=400000),
            case(4, "HIDDEN_URL_OPENED", "high", "Hidden honeytoken URL opened", "Hidden URL candles.example.com/internal/ai/admin/env/7b3c1d9e5f2a4c68 opened by 203.0.113.99. Taken from candles.example.com/.env by 198.51.100.23.", ["No normal visitor should know this URL. It was in a fake file.", "Check the address and its other activity. No real data was exposed."], ip="203.0.113.99", ago=1800),
            case(5, "CANARYTOKEN_TRIGGERED", "high", "Canarytokens alarm: trap token used", "Canarytokens: AWS key used from 203.0.113.88 at 2030-05-18T03:30:00Z (Mozilla/5.0). No real access.", ["A trap key was used outside your server. Nothing real is behind it.", "Open the Canarytokens email for the source address and activity."], ip="203.0.113.88", ago=1200),
        ],
        "days": days,
        "logins": [{"time": iso(now - ago), "ip": ip, "user": "deploy", "fresh": ago == 3000} for ago, ip in ((90000, "192.0.2.77"), (9000, "192.0.2.77"), (3000, "198.51.100.24"))],
        "login_ips": ["192.0.2.77", "198.51.100.24"]})
    def who(ip, ago, *steps, **more):
        rows = [{"time": iso(now - a), "until": iso(now - a + 200), "door": d, "text": t, "count": n} for a, d, t, n in steps]
        return {"ip": ip, "first_seen": rows[0]["time"], "last_seen": iso(now - ago), "doors": list(dict.fromkeys(r["door"] for r in rows)), "tries": sum(r["count"] for r in rows if r["door"] != "key"), "fake_keys": 0, "got_in": False, "steps": rows, **more}

    put(f"{root}/var/attackers.json", [
        who("203.0.113.201", 3800, (9400, "ssh", "last as root", 64), (7900, "web", "blog.example.net/wp-login.php (Go script)", 12), (3800, "key", "Used at candles.example.com/internal/ai/v1/models. Taken from candles.example.com/.env by 203.0.113.48.", 1), fake_keys=1),
        who("198.51.100.140", 900, (5200, "fake_ssh", "port 2222 client SSH-2.0-Go", 3), (900, "ssh", "last as admin", 188)),
        who("203.0.113.77", 15000, (16100, "web", "candles.example.com/.env (curl)", 41), (15000, "ssh", "last as ubuntu", 9)),
    ])
    put(f"{root}/var/wants.json", {"day": iso(now)[:10],
        "paths": {"/.env": 812, "/.git/config": 540, "/wp-login.php": 431, "/xmlrpc.php": 390, "/.env.production": 288, "/config.json": 160, "/.aws/credentials": 121, "/wp-config.php.bak": 77, "/backup.sql": 40, "/k.php": 22},
        "names": {"root": 5120, "admin": 1904, "ubuntu": 822, "test": 610, "postgres": 344, "oracle": 208, "deploy": 160, "git": 96, "pi": 71, "minecraft": 18}})
    put(f"{root}/var/baits.jsonl", "".join(json.dumps({"token": f"{i:016x}", "time": iso(now - i * 7000)}) + "\n" for i in range(41)))
    put(f"{root}/var/watch.json", {k: {f"{k}{i}": "" for i in range(n)} for k, n in (("keys", 2), ("accounts", 4), ("ports", 3), ("jobs", 9), ("services", 14), ("settings", 2))})
    put(f"{root}/var/heartbeat.json", {"host": "demo", "time": iso(now), "last_run_seconds": int(now) + 86000, "errors": []})


def seed(root):
    random.seed(7)
    root, now = os.path.abspath(root), time.time()
    if os.path.exists(f"{root}/var"):
        sys.exit(f"{root}/var already exists; pick an empty folder")
    web = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../web/dist")
    put(f"{root}/access.log", "")
    put(f"{root}/periods.json", {"name": "demo", "host": "demo", "state_dir": f"{root}/var", "monitors_file": f"{root}/monitors.yaml", "web_dir": os.path.normpath(web), "sources": [], "honeyports": [{"name": "fake-ssh", "port": 2222, "banner": "SSH-2.0-OpenSSH_9.6"}], "analytics": {"enabled": True, "log_path": f"{root}/access.log", "format": "caddy_json"}, "alerts": {"channels": []}, "traps": {"enabled": True, "hosts": ["candles.example.com"], "paths": ["/.env", "/.git/config", "/wp-login.php"]}})
    put(f"{root}/monitors.yaml", "server:\n  title: Periods\n  subtitle: demo\nmonitors:\n" + "".join(monitor(root, now, s) for s in SITES))
    inc = [("Clients", "Bakery", "Condition failed: [STATUS] == 200 (observed: 502)", 0.9, 340), ("Personal", "Blog", "connection timed out", 6.2, 1260), ("Infrastructure", "Postgres", "connection refused", 19.5, 95)]
    put(f"{root}/var/monitor/incidents.json", [{"id": f"{i:016x}", "monitor_id": slug(f"{g} {n}"), "monitor_name": n, "group": g, "status": "resolved", "severity": "critical", "started_at": iso(now - d * 86400), "resolved_at": iso(now - d * 86400 + s), "duration_seconds": s, "failure_count": s // 60, "summary": why} for i, (g, n, why, d, s) in enumerate(inc)])
    traffic(root, now)
    security(root, now)


def shoot(base, out):
    from playwright.sync_api import sync_playwright

    os.makedirs(out, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None)
        c = b.new_context(viewport={"width": 1360, "height": 850}, device_scale_factor=1.5)
        g = c.new_page()
        g.goto(base)
        g.fill("input[type=password]", "demo-demo")
        g.click("button[type=submit]")
        g.wait_for_selector("text=Check all")
        g.wait_for_timeout(1500)
        g.screenshot(path=f"{out}/monitors.png")
        g.click("text=Candle Shop")
        g.wait_for_timeout(1200)
        g.screenshot(path=f"{out}/monitor.png")
        g.keyboard.press("Escape")
        for name in ("Traffic", "Security"):
            g.click(f'nav[aria-label=Primary] >> text="{name}"')
            g.wait_for_timeout(1000)
            if name == "Security":
                g.screenshot(path=f"{out}/traps.png")
                g.click("section[aria-label=Cases] button[aria-expanded] >> nth=0")
                g.click("section[aria-label=Attackers] button[aria-expanded] >> nth=0")
                g.wait_for_timeout(500)
            g.screenshot(path=f"{out}/{name.lower()}.png", full_page=name == "Security")
        m = b.new_context(viewport={"width": 390, "height": 800}, device_scale_factor=2, storage_state=c.storage_state()).new_page()
        m.goto(base)
        m.wait_for_timeout(1500)
        m.screenshot(path=f"{out}/mobile.png")
        g.click('nav[aria-label=Primary] >> text="Monitors"')
        g.click('[aria-label="Switch to light mode"]')
        g.wait_for_timeout(600)
        g.screenshot(path=f"{out}/light.png")


if len(sys.argv) == 4 and sys.argv[1] == "--shoot":
    shoot(sys.argv[2].rstrip("/"), sys.argv[3])
elif len(sys.argv) == 2 and not sys.argv[1].startswith("-"):
    seed(sys.argv[1])
else:
    sys.exit(__doc__)
