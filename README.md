# Periods

One small tool for a server you own: uptime checks, visitor traffic per project, and a security
sentinel. Written in [Blood](https://blood-lang.org), with the dashboard from Supper in blood red.

Periods only watches. It never blocks an address, touches a firewall, kills a process or changes an
account.

## What you get

- **Monitors** in categories: HTTP, TCP, TLS, DNS and WebSocket checks with conditions such as
  `[STATUS] == 200`, `[RESPONSE_TIME] < 500`, `[BODY].status == ok` or
  `[CERTIFICATE_EXPIRATION] > 168h`. A site that only misses its `[RESPONSE_TIME]` limit shows as
  slow, not down, and does not alert. Incidents, 90 days of uptime, badges, RSS, `/metrics`.
- **Traffic** per site from the Caddy access log: hits, visitors, bots, AI bots, errors, top
  pages and top bots. Scanners are grouped, one line per address and day; red flags are kept for what
  needs you, like a secret file that anyone can read.
- **Security**: SSH logins from new addresses, logins after repeated failures, secret files that are
  readable on the web, tripwire files. SSH bots are just a number per day.
- **Traps**: fake SSH ports and fake pages (`/.env`, `/wp-login.php` and friends) that write down who
  took the bait. `robots.txt` hides a folder that only badly behaved crawlers open.
- **Alerts**: ntfy, email, webhook, Discord, Slack, Telegram, Gotify. Security alerts can go through
  the same providers.
- **Config page**: edit monitors in a form or as YAML, with line errors, history and restore.
- Everything older than 90 days is dropped, and logs have a size cap.

## Install

Needs Blood `0.0.25`, `curl` 7.86 or newer, `openssl`, and `bun` to build the dashboard.

```sh
(cd web && bun install && bun run build)
blood pkg fetch
blood build periods.main -o ~/.local/bin/periods
mkdir -p ~/.local/share/periods && cp -r web/dist ~/.local/share/periods/web

mkdir -p ~/periods && cd ~/periods
periods init                 # or: periods init --mode system
```

`init` writes `periods.yaml`, `monitors.yaml`, `web.env` with a random password, and systemd units,
then prints the next step. The dashboard listens on `127.0.0.1:8787`; put a reverse proxy with HTTPS
in front of it.

## Two config files

| File | Holds | Editable in the dashboard |
| --- | --- | --- |
| `periods.yaml` | log sources, sentinel channels, fake ports, traps, traffic log | no |
| `monitors.yaml` | title, monitors, alert providers, maintenance | yes |

They are separate because sources and `exec` channels run commands. Someone who gets into the
dashboard must not be able to run anything on the server. Comments in `monitors.yaml` are lost when
you save from the dashboard. A secret written as `${NAME}` is read from the environment.

## Traffic from Caddy

```caddyfile
log {
    output file /var/log/caddy/periods-access.json {
        roll_size 50MiB
        roll_keep 3
        mode 0640
    }
    format json
}
```

Then set `analytics.enabled: true` and `analytics.log_path`. Name the sites that should serve decoys
in `traps.hosts` and route the trap paths there to Periods. On any other site, a readable secret file
is reported as an incident, not as a trap.

## Watching Periods itself

`GET /api/v1/ready` answers 200 while the uptime checks and the sentinel are both running, and 503
when either has stalled. It needs no login. Tie an outside heartbeat to it, for example in cron:

```sh
* * * * * curl -fsS -m 10 -o /dev/null http://127.0.0.1:8787/api/v1/ready && curl -fsS -m 10 -o /dev/null https://YOUR-HEARTBEAT-URL
```

## Processes

| Command | Job |
| --- | --- |
| `periods web` | dashboard, API and uptime checks |
| `periods run-loop` | security logs, traffic, tripwires, cleanup |
| `periods honey` | fake SSH ports |

`periods help` lists the rest.

## Security notes

- Without `--auth password` it only listens on loopback and only answers to local host names.
- Sessions last 12 hours (`PERIODS_SESSION_HOURS`), are stored hashed, and end when the password
  changes. Ten wrong passwords from one address lock it out for ten minutes.
- Writes need a matching `Origin`. Pages ship a strict content security policy and load nothing from
  other hosts.
- Secrets never reach the browser and are passed to `curl` over stdin, not on the command line.

## Tests

```sh
blood test
python3 tests/api_smoke.py http://127.0.0.1:8787 <password>   # throwaway config only, it edits monitors
```
