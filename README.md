<p align="center">
  <img src="docs/images/logo.svg" alt="Periods: uptime, traffic and security for one server" width="720">
</p>

<p align="center">
  Know when a site goes down, who visits it, and who is trying to break in.<br>
  One small program and one dashboard, written in <a href="https://blood-lang.org">Blood</a>.
</p>

![The monitors page: twelve sites in four categories, one of them slow](docs/images/monitors.png)

> **Periods only watches.** It never blocks an address, touches a firewall, kills a process or
> changes an account.

## What you get

| | |
| --- | --- |
| **Uptime** | HTTP, TCP, TLS, DNS and WebSocket checks, sorted into categories, with incidents and 90 days of history. A slow site shows as slow, not down. |
| **Traffic** | Hits, visitors, bots, AI bots and errors for every site, read from your Caddy log. No tracking script. |
| **Security** | SSH logins from new addresses, secret files anyone can read, and tripwire files. SSH bots are just a number per day. |
| **Attackers** | A short list of addresses that tried more than one way in or used a fake key, with what each one did. Everyone else stays a number. |
| **Certificates** | One message when HTTPS certificates have 10 days left, and again at 3. |
| **Server watch** | An alert when a new SSH key, account, open port, scheduled job or service shows up. |
| **Traps** | Fake SSH ports and fake pages like `/.env`. Every visitor gets different fake keys, so you know who took a key when someone uses it. |
| **Alerts** | ntfy, email, webhook, Discord, Slack, Telegram and Gotify. |
| **Extras** | Maintenance windows, config editor with history and restore, badges, RSS and `/metrics`. |

Everything older than 90 days is deleted, and logs have a size cap.

## Screenshots

**Traffic.** Scanners are grouped, one line per address and day. Red flags are only for what needs you.

![The traffic page](docs/images/traffic.png)

**Security.** Each case says what happened and what to do.

![The security page](docs/images/security.png)

<details>
<summary><b>More:</b> one monitor, light mode, phone</summary>
<br>

![One monitor in detail](docs/images/monitor.png)

![Light mode](docs/images/light.png)

<img src="docs/images/mobile.png" alt="Periods on a phone" width="320">

</details>

The sites and numbers in these pictures are made up.

## Install

You need Blood `0.0.25`, `curl` 7.86 or newer, `openssl`, and `bun` to build the dashboard.

**1. Build**

```sh
(cd web && bun install && bun run build)
blood pkg fetch
mkdir -p ~/.local/bin ~/.local/share/periods
blood build periods.main -o ~/.local/bin/periods
cp -r web/dist ~/.local/share/periods/web
```

**2. Set up**

```sh
mkdir -p ~/periods && cd ~/periods
periods init                 # or: periods init --mode system
```

This writes the two config files, systemd units, and `web.env` with a random password. It then prints
the command that starts everything.

**3. Open it**

The dashboard listens on `127.0.0.1:8787`. Put a reverse proxy with HTTPS in front of it before you
open it to the internet.

## Configure

There are two config files:

| File | Holds | Editable in the dashboard |
| --- | --- | --- |
| `monitors.yaml` | monitors, alert providers, maintenance, title | yes |
| `periods.yaml` | log sources, security alerts, traps, traffic log | no |

They are separate on purpose. `periods.yaml` can run commands, so someone who gets into the dashboard
must not be able to change it.

A monitor looks like this:

```yaml
monitors:
  - id: blog
    name: Blog
    group: Personal
    type: http
    url: https://blog.example.com
    interval: 1m
    conditions:
      - '[STATUS] == 200'
      - '[RESPONSE_TIME] < 500'
```

Conditions can also check the reply, like `[BODY].status == ok`, or a certificate, like
`[CERTIFICATE_EXPIRATION] > 168h`. See [`monitors.example.yaml`](monitors.example.yaml) and
[`periods.example.yaml`](periods.example.yaml) for more. Write a secret as `${NAME}` to read it from
the environment. Saving from the dashboard removes comments from `monitors.yaml`.

<details>
<summary><b>Install it on your phone</b></summary>
<br>

Open the dashboard over HTTPS. On Android, pick "Install app" in the Chrome menu. On iPhone, tap
Share, then "Add to Home Screen". It needs a connection and never shows saved numbers. Without one it
says it can't reach Periods.

</details>

<details>
<summary><b>Traffic from Caddy</b></summary>
<br>

Add this to each site in your Caddyfile:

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

Then set `analytics.enabled: true` and `analytics.log_path` in `periods.yaml`. The user that runs
Periods must be able to read the log.

[`deploy/caddy-periods-log.py`](deploy/caddy-periods-log.py) prints a copy of your Caddyfile with this
added to every site. Its version also keeps cookies, login headers and common secrets in links out of
the log.

</details>

<details>
<summary><b>Fake pages</b></summary>
<br>

List the sites that should serve fake pages in `traps.hosts`, and send the trap paths on those sites
to Periods. On any other site, a readable secret file is reported as a real leak.

The fake `.env` holds an admin login and an AI key that are different for every visitor. They lead to
fake pages under `/internal/`, so send that path to Periods too. Trap hits are only counted. You get
an alert when someone comes back and uses a key, with the visit it came from.

`robots.txt` on the dashboard also names an off-limits folder. Only crawlers that ignore the rules end
up there.

</details>

<details>
<summary><b>Server watch</b></summary>
<br>

On by default. Once a minute Periods looks at SSH keys, accounts and sudo rights, open ports, cron
jobs, systemd services and the SSH settings. The first look only learns what is there. Your own
changes alert too, so resolve those cases.

Without root it can't read other users' keys or root's. It also can't stop someone who already is
root from hiding. To leave a kind out, add it to `watch.skip` in `periods.yaml`.

</details>

<details>
<summary><b>Get told when Periods itself stops</b></summary>
<br>

`GET /api/v1/ready` answers 200 while the uptime checks and the security part are both running, and
503 when either has stalled. It needs no login. Tie an outside heartbeat service to it with cron:

```sh
* * * * * curl -fsS -m 10 -o /dev/null http://127.0.0.1:8787/api/v1/ready && curl -fsS -m 10 -o /dev/null https://YOUR-HEARTBEAT-URL
```

</details>

<details>
<summary><b>Commands</b></summary>
<br>

| Command | Job |
| --- | --- |
| `periods web` | dashboard, API and uptime checks |
| `periods run-loop` | security logs, traffic, tripwires, cleanup |
| `periods honey` | fake SSH ports |
| `periods check` | checks both config files |
| `periods test-alert` | sends a test security alert |

`periods help` lists the rest.

</details>

## How light is it

Measured for 24 hours on a small 6 core server with 19 monitors, most checked once a minute. A test
opened 900 pages every hour.

| | After 24 hours |
| --- | --- |
| Memory, dashboard and checks | 71 MB |
| Memory, security watcher | 8 MB |
| Memory, fake SSH port | 12 MB |
| CPU, all together | about 11% of one core (dashboard peak 27%) |
| Data on disk | 2 to 6 MB, trimmed by itself |

A dashboard that just started uses about 20 MB. Most of the rest is Linux handing out memory in 2 MB
blocks (transparent huge pages set to `always`). systemd restarts the dashboard if it ever passes
400 MB. Fewer checks per minute means less CPU, because each web check starts `curl`.

## How it protects itself

- Without a password it only listens on the server itself and only answers to local host names.
- Sessions last 12 hours (`PERIODS_SESSION_HOURS`), are stored hashed, and end when the password
  changes. Ten wrong passwords from one address lock it out for ten minutes.
- Changes need a matching `Origin`. Pages have a strict content security policy and load nothing from
  other hosts.
- Saved secrets never reach the browser or the process list.

## Development

```sh
blood test
python3 tests/api_smoke.py http://127.0.0.1:8787 <password>   # throwaway config only, it edits monitors
python3 docs/demo.py /tmp/periods-demo                        # demo data, also used for the screenshots
```
