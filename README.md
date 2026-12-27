# Periods

Periods is a Blood-only, observe-only uptime monitor and security sentinel for servers. It merges the monitoring ideas of Supper with the security sentinel that was Senthil.

It checks your projects, reads local security and web traffic signals, scores them with explainable rules, tracks incidents as cases, and sends alerts to channels you configure.

The merged dashboard is the brutalist Supper-style board in a near-black and blood-red theme.

It does **not** block IPs, modify firewall rules, kill processes, rotate credentials, or change system state. It is a flight recorder + smoke detector, not an auto-remediation agent.

## Status

v1 prototype. Built for Blood `0.0.25`.

Blood is early pre-alpha. Periods v1 keeps the risky parts out: no privileged actions, no unaudited TLS in the app, no direct provider SDKs. For external transports (Telegram/Slack/etc.) and external AI providers, use the `exec` channel/AI hook so credentials and TLS stay in tools you already trust.

## What it does

- Reads log files and command output (observe-only).
- Parses SSH/auth signals (`sshd` parser) and generic JSONL/raw lines.
- Applies deterministic rules:
  - `SSH_AUTH_FAILURE`
  - `SSH_FAIL_BURST`
  - `SSH_SUCCESS_AFTER_FAILURES`
  - `SSH_AUTH_CLOSE`
  - `PRIVILEGED_ACTIVITY`
  - `HONEYPORT_HIT`
  - `CANARY_TOUCHED`
  - `CANARY_MISSING`
- SSH failure bursts use a real sliding time window (`dedup_window_seconds` is the window).
- Tracks local state and cases in JSON files (atomic writes), plus `heartbeat.json`.
- Emits structured JSON alerts.
- Supports multi-channel alert dispatch:
  - `stdout`
  - `file`
  - `exec` (user-defined command, user-defined credentials/env)
  - `webhook` (JSON POST via curl, good for local/internal receivers)
  - `ntfy` (typed config; uses curl transport)
  - `gotify` (typed config; uses curl transport)
- Allowlists/suppressions via `policy` (ignore known IPs/rules).
- Case workflow: `cases`, `case-show`, `resolve`, `stats`.
- Local HTML dashboard/report: `report` writes `var/dashboard.html`.
- Optional local web UI: `web` (or `--web`) binds `127.0.0.1:8787` by default, shows live cases, case detail, and can resolve/reopen cases. Optional token auth (`--auth token`, `PERIODS_WEB_TOKEN`). Never exposes TLS; use an SSH tunnel or reverse proxy for remote access. Visual language follows blood-lang.org (near-black, blood crimson, OpenMono Kinky and Anton webfonts embedded from the public Blood site).
- Install helpers: `init` scaffolds config, state dir and user/system systemd units; `service` regenerates units for either mode.
- Run loop: `run-loop --iterations N` (`0` = run forever; uses configured poll interval between ticks).
- AI advisor modes: `command` or `local_http` (localhost-only; supports Ollama-style `{"response": "..."}` wrapper and `model` field).
- Optional AI advice is appended to alert evidence; AI never takes actions.
- Alert channels honor `rate_limit_per_hour`; `exec` supports `pass_payload_stdin`.
- Observe-only honeyport listener (high ports, TCP, fake banner, records source IP, no shell/auth/outbound).
- Canary token files: `canary-init` plants a decoy file; `canary-check` raises critical alerts if it is modified or missing.
- Export bundle for fleet shipping: `export` writes `var/export.json`.

## Monitor, traffic, and trap features

- **Monitors**: `http`, `https`, `tcp`, `tls`, and `dns` checks. HTTPS and certificate checks run through `curl`/`openssl` (Blood's own TLS is still unaudited). Conditions support `[STATUS] == 200`, `[STATUS] == any(200, 204)`, `[RESPONSE_TIME] < 500`, `[BODY] contains "ok"`, and `[CERTIFICATE_EXPIRATION] > 14`.
- **Incidents**: a monitor transition to down opens an incident and sends an alert; recovery resolves it. Incidents are resolved/reopened from the dashboard or API.
- **Traffic analytics**: reads Caddy JSON access logs incrementally, aggregates per host, classifies humans vs bots vs AI crawlers, tracks hits/visitors/errors, top paths and top bot names, and detects sensitive-path probes, likely exposure, injection-like requests, and high-volume IPs.
- **Web traps**: configured decoy paths (`/.env`, `/.git/config`, `/wp-login.php`, `/admin`, `/phpmyadmin`) return harmless fake data when routed to Periods. Trap hits from access logs become security cases.
- **Config tab**: edit, validate, save, reload, and restore the previous config from the dashboard. JSON and YAML config files are supported (detected by `.yaml`/`.yml`). Saves are validated before replacing the file and a `.bak` copy is kept. Changes apply on the next sentinel tick.
- **More channels**: `discord`, `slack`, `telegram`, and `email` (via `curl`) join `stdout`, `file`, `exec`, `webhook`, `ntfy`, and `gotify`.
- **Maintenance windows**: optional `maintenance[]` with RFC3339 or `HH:MM` UTC ranges, days, and `*`/monitor id/`group:Name` targets; matching monitors skip checks during the window.
- **Live updates and status**: `/api/events` is a Server-Sent Events snapshot stream (auto-reconnect), with `/api/v1/health`, `/api/v1/status`, `/metrics`, `/api/v1/badges/<id>/status.svg`, and `/api/v1/feed.rss`. Status, metrics, badges, and RSS require the dashboard login unless `public_status: true`; health is always public.
- **WebSocket checks**: `ws`/`wss` monitor types use curl's WebSocket upgrade handshake.
- **Project board**: one pod per monitor/traffic host with uptime, latency, history bars, hits, visitors, humans, bots, AI bots, errors, and red flags. The Security tab keeps the case workflow and resolve controls.

## Project layout

```text
.
├── package.blood
├── main.blood          # security sentinel, CLI, and state
├── periods.blood       # monitors, incidents, traffic analytics, config editor helpers
├── periods_web.blood   # Periods API routes and trap responses
├── periods_ui.blood    # brutalist Periods dashboard and login HTML
├── periods.json        # example merged config (JSON)
├── periods.example.yaml # example YAML config
├── samples/auth.log    # sample SSH log for safe simulation
├── samples/caddy-access.log # sample Caddy JSON access log for analytics
└── var/                # local state/alerts (created at runtime, gitignored)
```

## Quick start

Check Blood:

```sh
blood --version
```

Validate config:

```sh
blood run -- check --config periods.json
```

Run a safe simulation (no system changes, reads only the sample file):

```sh
blood run -- simulate --config periods.json --input samples/auth.log --parser sshd
```

Run configured sources once (observe-only):

```sh
blood run -- run-once --config periods.json
```

Send a test alert:

```sh
blood run -- test-alert --config periods.json
```

List cases / stats:

```sh
blood run -- cases --config periods.json
blood run -- stats --config periods.json
blood run -- case-show --config periods.json --id <case_id>
blood run -- resolve --config periods.json --id <case_id>
blood run -- report --config periods.json
blood run -- export --config periods.json
blood run -- run-loop --config periods.json --iterations 3
blood run -- run-loop --config periods.json --iterations 0
```

Honeyport listener (separate process, high port only, observe-only):

```sh
blood run -- honey --config periods.json --port 2222 --count 0
# --count 1 is handy for a local test
```

Canary files:

```sh
blood run -- canary-init --config periods.json --name aws-demo --path ./canary.txt
blood run -- canary-check --config periods.json
```

Local web UI:

```sh
blood run -- web --config periods.json --bind 127.0.0.1:8787
# from your laptop: ssh -L 8787:127.0.0.1:8787 my-server
# optional token auth (required for any non-loopback bind):
PERIODS_WEB_TOKEN=change-me blood run -- web --config periods.json --auth token
# senthil --web --config periods.json is accepted too
```

Scaffold a user or system install:

```sh
blood run -- init --dir ./senthil --mode user --host my-server
blood run -- init --dir ./senthil --mode system --host my-server
blood run -- service --config ./senthil/periods.json --mode system --out ./units
```

`init` writes `periods.json`, `var/`, `systemd/senthil.service`, `systemd/senthil-web.service`, and `systemd/senthil-honey.service` when a honeyport is configured. It does not start or install anything. Units are generated for the sentinel, honeyport listener, and loopback web dashboard (`senthil.service`, `senthil-honey.service`, `senthil-web.service`).

## Config

Use `periods.json` as the base template. See `periods.ntfy-gotify.example.json` for ntfy/gotify/webhook channel examples.

Important fields:

- `state_dir`: where Periods stores `state.json` and alert logs.
- `sources[]`: `file` or `command` collectors.
- `alerts.channels[]`: alert destinations (`stdout`, `file`, `exec`, `webhook`, `ntfy`, `gotify`).
- `policy`: allow/suppress IPs and suppress rules.
- `ai`: optional advisor hook (`command` or `local_http` localhost-only). `model` is used by `local_http` (Ollama-style `/api/generate`; defaults to `llama3` if empty).
- `honeyports[]`: `name`, `port`, `banner` for the observe-only listener. Use high ports; run one `honey --port` process per configured port.
- `alerts.dedup_window_seconds`: alert dedup window and SSH failure burst window in seconds.
- `monitors[]`: `id`, `name`, `group`, `type` (`http`/`https`/`tcp`/`tls`/`dns`), `url`, `method`, `interval` seconds, `timeout` seconds, `conditions[]`, `tags[]`, `paused`, `degraded_threshold_ms`.
- `analytics`: `enabled`, `log_path` (Caddy JSON access log), `format: "caddy_json"`.
- `traps`: `enabled`, `paths[]`, `banner` for configured decoy routes.

Example (`periods.json` is the runnable template):

```json
{
  "name": "periods",
  "host": "my-server",
  "poll_seconds": 5,
  "state_dir": "./var",
  "sources": [
    { "name": "auth-journal", "kind": "command", "path": "", "parser": "sshd", "command": "journalctl -u ssh --since '2 minutes ago' --no-pager" }
  ],
  "alerts": {
    "dedup_window_seconds": 300,
    "channels": [
      { "name": "local-file", "kind": "file", "min_severity": "info", "path": "./var/alerts.jsonl", "command": "", "pass_payload_stdin": false, "rate_limit_per_hour": 0, "url": "", "topic": "", "token": "", "transport": "exec", "title_prefix": "" },
      { "name": "phone", "kind": "ntfy", "min_severity": "high", "path": "", "command": "", "pass_payload_stdin": false, "rate_limit_per_hour": 30, "url": "https://ntfy.sh", "topic": "${NTFY_TOPIC}", "token": "${NTFY_TOKEN}", "transport": "exec", "title_prefix": "[periods]" }
    ]
  },
  "ai": { "enabled": false, "mode": "command", "command": "", "prompt_file": "", "http_url": "", "model": "" },
  "honeyports": [],
  "policy": { "allow_ips": ["127.0.0.1"], "suppress_ips": [], "suppress_rules": [] },
  "monitors": [
    { "id": "notes", "name": "Notes", "group": "projects", "type": "http", "url": "https://notes.example.com/", "method": "GET", "interval": 60, "timeout": 10, "conditions": ["[STATUS] == 200"], "tags": [], "paused": false, "degraded_threshold_ms": 0 }
  ],
  "analytics": { "enabled": true, "log_path": "/var/log/caddy/access.json", "format": "caddy_json" },
  "traps": { "enabled": true, "paths": ["/.env", "/.git/config", "/wp-login.php", "/admin", "/phpmyadmin"], "banner": "Periods trap" }
}
```

The monitor, analytics, and trap sections are optional, so older configs still load.

## Alert payload

Periods emits JSON alerts with stable fields:

- `id`, `case_id`, `time`, `host`
- `severity`, `verdict`, `score`
- `title`, `summary`
- `evidence[]`
- `recommended_next_steps[]`
- `source`

For `exec` channels, Periods sets environment variables:

- `SENTHIL_ALERT_JSON`
- `SENTHIL_ALERT_TEXT`
- `SENTHIL_ALERT_TITLE`
- `SENTHIL_ALERT_SEVERITY`
- `SENTHIL_ALERT_CASE_ID`
- `SENTHIL_ALERT_VERDICT`

## AI advisor hook

The AI advisor is optional and advisory only. It cannot execute response actions.

Recommended v1 mode: `command`.

- Periods writes alert JSON to `SENTHIL_AI_PROMPT_FILE`.
- Periods runs your command.
- Your command can call a local model (Ollama) or any provider tool you trust.
- If stdout is JSON with `verdict`, `confidence`, `summary`, `recommended_next_step`, Periods appends it to alert evidence.

This keeps provider credentials and TLS outside the Blood binary.

## Safety model

- Observe-only by design.
- No root required for v1.
- No firewall or system modification.
- No raw secrets in source.
- Prefer running as a dedicated unprivileged user with read-only access to needed logs.
- Treat logs as untrusted input (including for AI prompts).

## Limitations (v1)

- Simple line parsers (not a full SIEM parser set).
- Local JSON state files (no central fleet backend yet).
- `run-loop` can run continuously, but production supervision should still be done by systemd/cron/supervisor.
- No built-in TLS transport (by design in v1).
- Command sources are deduped by seen line fingerprint (bounded local history).
- Local file sources track byte offsets and reset on log rotation.
- Honeyport listener handles one port per process and records source IP/port/name only (no payload capture).
- Canary checks detect modified or missing files, not reads (access-time based detection is unreliable on Linux).
- No central fleet relay yet; `export` only writes a local bundle.
- Blood is pre-alpha; pin toolchain and expect breaking changes.

## Next steps

- Add nginx/sudo/nftables parsers.
- Add per-rule scoring/window tuning.
- Add central fleet relay/UI (current `export` is only the first step).
- Add `senthil init`.
- Capture honeyport payload bytes (currently records source IP/port/name only).


## Deployment notes

Use `senthil init --mode user` for a no-sudo install under your home (recommended on a small VPS). Use `--mode system` for a dedicated `senthil` system user with `/etc/systemd/system` units; that install needs sudo and log access grants. Generated units are written to `<dir>/systemd/`; copy them into the user or system systemd directory and enable.

Static example units are also in `deploy/senthil.service` and `deploy/senthil-honey.service`. Adjust binary/config paths first.

- Run as a dedicated unprivileged user (`senthil`).
- Give read-only access to only the logs you need.
- Keep honeyports on high ports (above 1024); privileged low ports need extra setup and are out of scope.
- Honeyport binds `0.0.0.0:<port>`. Run it only on ports that are genuinely unused. It sends one banner and closes the connection; it does not read payload or execute anything.
- `run-loop` writes `heartbeat.json` each tick; watch that file (or this process) externally.
- Periods never blocks or changes firewall rules.
- Web UI binds loopback by default. Non-loopback binds require `--auth token`; still use an SSH tunnel or TLS reverse proxy because the server speaks plain HTTP.
- System mode is observe-only too. Do not run the whole service as root.


## Periods merge status

Ported from Supper: project board, multi-protocol checks (http/tcp/tls/dns/ws/wss), conditions, incidents with open/resolve, per-monitor intervals, maintenance windows, alert dispatch including discord/slack/telegram/email, traffic analytics with bot/AI classification, web traps, YAML and JSON config, config validate/save/rollback, SSE updates, health/status/metrics/badges/RSS endpoints, and token/password login.

Still different: config is JSON/YAML in Periods' schema rather than Supper's exact YAML schema, probes use curl/openssl wrappers instead of native TLS, email sends through curl SMTP, and the UI is a new Blood-red board rather than Supper's React app. The old Senthil commands and state formats remain compatible.
