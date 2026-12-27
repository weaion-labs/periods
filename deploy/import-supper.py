#!/usr/bin/env python3
"""One-off: copy uptime history from a Supper database into a Periods state folder.

usage: import-supper.py supper.db STATE_DIR      (Periods must be stopped)

Only reads the database. Refuses to touch a state folder that already has monitor history.
"""
import json, os, re, sqlite3, sys
from collections import OrderedDict
from datetime import datetime, timezone

db, root = sys.argv[1], os.path.join(sys.argv[2], "monitor")
os.umask(0o077)
if os.path.isdir(os.path.join(root, "monitors")) and os.listdir(os.path.join(root, "monitors")):
    sys.exit(f"{root}/monitors already has history, not importing over it")


def iso(ms):
    return datetime.fromtimestamp(ms / 1000, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + f"{ms % 1000:03d}Z"


def save(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        f.write(text)


con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
con.row_factory = sqlite3.Row
runs = OrderedDict()
for r in con.execute("select * from probe_results order by ts"):
    runs.setdefault(r["monitor_id"], []).append(r)
for mid, rows in runs.items():
    if not re.fullmatch(r"[a-z0-9-]+", mid):
        print("skipping odd id", mid)
        continue
    lines, hours, days, recent, lat = [], OrderedDict(), OrderedDict(), [], []
    for r in rows:
        p = json.loads(r["payload"])
        line = {"id": r["id"], "timestamp": iso(r["ts"]), "status": r["status"], "success": bool(r["success"])}
        if p.get("status_code"):
            line["status_code"] = p["status_code"]
        line["duration_ms"] = r["duration_ms"]
        line["protocol"] = p.get("protocol", "")
        if p.get("errors"):
            line["errors"] = [p["errors"][0][:200]]
        lines.append(json.dumps(line, separators=(",", ":")))
        if r["status"] == "maintenance":
            continue
        sec = r["ts"] // 1000
        for bucket, size in ((hours, 3600), (days, 86400)):
            b = bucket.setdefault(sec // size, {"t": sec // size, "n": 0, "ok": 0})
            b["n"] += 1
            b["ok"] += 1 if r["success"] else 0
        recent.append(sec * 2 + (1 if r["success"] else 0))
        if r["success"]:
            lat.append(r["duration_ms"])
    base = os.path.join(root, "monitors", mid)
    save(base + "/history.jsonl", "\n".join(lines[-500:]) + "\n")
    save(base + "/roll.json", json.dumps({"hours": list(hours.values()), "days": list(days.values()), "lat": lat[-500:], "recent": recent[-500:]}, separators=(",", ":")))

inc = []
for r in con.execute("select * from incidents order by started_at desc limit 500"):
    d = {k: r[k] for k in ("id", "monitor_id", "monitor_name", "status", "severity", "duration_seconds", "failure_count", "summary")}
    d.update(group=r["grp"], started_at=iso(r["started_at"]), failed_conditions=json.loads(r["failed_conditions"] or "[]") or [])
    if r["resolved_at"]:
        d["resolved_at"] = iso(r["resolved_at"])
    inc.append(d)
save(root + "/incidents.json", json.dumps(inc))
save(root + "/open.json", json.dumps([i["monitor_id"] for i in inc if i["status"] == "open"]))
print(f"{len(runs)} monitors, {sum(map(len, runs.values()))} checks, {len(inc)} incidents")
