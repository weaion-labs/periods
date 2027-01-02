<p align="center">
  <img src="docs/images/logo.svg" alt="Periods: traps and watch for one server" width="720">
</p>

<p align="center">
  <img src="docs/images/blood-badge.svg" alt="Traps for bots, written in Blood" height="36">
</p>

<p align="center">
  <b>Fake files for bots. Real signals for you.</b><br>
  A small trap and watchtower for one server, written in <a href="https://blood-lang.org">Blood</a>.
</p>

![The security and traps page: cases, attackers and what bots want](docs/images/traps.png)

> **Periods is a trap first, and a monitor too.** It answers bots with fake secrets and hidden
> honeytokens, then shows who took the bait. It also watches uptime, traffic and the server itself.
> It only watches: it never blocks an address, touches a firewall, kills a process or changes an
> account.

## Why traps first

Every site has a front door and a junk drawer. Bots go straight for `.env`, `.git/config`, old
backups and admin logins. Periods answers those requests with small fake files, keys made for each
visitor and hidden URLs. If a key is used later, or a hidden URL is opened, you get an alert naming
the visitor and the file it came from.

The same tiny process checks your sites and reads traffic too, because knowing what is down and who
visits should not need a second stack.

**Light by design:** one small binary, no database and no container for Periods itself. After a
fresh start the dashboard uses about 6.6 MB and the watcher 5.3 MB, with 0 huge pages. Full numbers
are [below](#how-light-is-it).

## What a bot gets

| Bot asks for | It gets | You get |
| --- | --- | --- |
| a secret file like `.env` or `.aws/credentials` | a fake file under 2 KB with visitor-only keys | a count, or an alert when a key is used |
| a fake login | "wrong password", then "locked" after 5 tries a day | attempts in the attacker view, passwords never stored |
| a hidden honeytoken URL | a plain 404 | an alert naming the fake file the URL came from |
| a fake key | a refusal | an alert with who used it and who took it |
| a Canarytokens AWS key or DNS host | nothing real | an alert from Canarytokens, relayed into Periods |
| random `.php` | a plain 404 | bot stats |
| more than 30 trap hits an hour | a tiny 404 | quieter logs |

## What you get

| | |
| --- | --- |
| **Traps** | Fake files, hidden honeypot URLs per file, fake logins, fake SSH ports, Canarytokens AWS key and DNS host. Every visitor gets different fake keys, so you know who took a key when someone uses it. |
| **Attackers** | A short list of addresses that tried more than one way in or used a fake key, with what each one did. Everyone else stays a number. |
| **Security** | SSH logins from new addresses, secret files anyone can read, and tripwire files. SSH bots are just a number per day. |
| **Server watch** | An alert when a new SSH key, account, open port, scheduled job or service shows up. Changes also show the newest recent SSH login address as a hint. |
| **Alerts** | ntfy, email, webhook, Discord, Slack, Telegram and Gotify. |
| **Uptime** | HTTP, TCP, TLS, DNS and WebSocket checks, sorted into categories, with incidents and 90 days of history. A slow site shows as slow, not down. |
| **Traffic** | Hits, visitors, bots, AI bots and errors for every site, read from your Caddy log. No tracking script. |
| **Certificates** | One message when HTTPS certificates have 10 days left, and again at 3. |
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

![The monitors page: sites in four categories, one of them slow](docs/images/monitors.png)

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

## Traps for bots

Bots ask every site for files like `/.env`. Periods answers with small fake ones. The keys inside
are different for every visitor, and you get an alert when someone comes back and uses one. Plain
trap hits are only counted.

### Put traps in front of a site

1. Add the site to `traps.sites` in `periods.yaml`, build the config again and restart Periods. Sites
   listed there only ever show traps, never the dashboard.
2. Print the block for your web server with `periods traps --caddy` or `periods traps --nginx`. It
   sends only junk paths to Periods. If Periods is down, only those paths fail.

On Caddy, a script can do step 2. It keeps a backup, reloads without a restart and puts the old file
back if any site starts to answer differently:

```sh
sudo bash deploy/caddy-traps.sh /path/to/periods 127.0.0.1:8787 example.com
```

Don't use it on sites that run PHP or serve real `config.json` / `config.js` files. Static or
trap-only sites are the safe fit. Never point a real `.well-known` path or app route at the traps.

### Trap settings

| Setting | What it does |
| --- | --- |
| `traps.enabled` | Turn the trap handlers on. |
| `traps.sites` | Sites that send only junk paths here and never show the dashboard. |
| `traps.hosts` | Sites that show the dashboard and should also serve traps on trap paths. |
| `traps.paths` | Extra exact paths to treat as traps on those hosts. |
| `traps.aws_id`, `traps.aws_secret` | Optional Canarytokens AWS key put in fake AWS, `.env` and JSON files. |
| `traps.canary_webhook` | Optional long random path that receives Canarytokens alerts. |
| `traps.dns_host` | Optional Canarytokens DNS name used as a fake mail host. |

### Every trap in the box

| Trap family | Paths | What it answers |
| --- | --- | --- |
| Environment | `.env`, `.env.*`, `.env_*`, `.env-*` in any folder | Fake app settings, DB values, admin login and AI key. |
| Git | `.git/config`, `.git/HEAD` | Small fake repository config or branch ref. Other `.git/*` paths get a plain 404. |
| Cloud keys | `.aws/credentials`, `.aws/config` | Fake AWS keys, or the real Canarytokens AWS key when set. |
| WordPress | `wp-config.*`, `.wp-config*`, `wp-config-*`, `wp-login.php`, `wp-admin*` | Fake config or a wrong-password login page. |
| XML-RPC | `xmlrpc.php` | XML-RPC "incorrect username or password" fault. |
| Backups | `*.sql` | Small fake MySQL dump with visitor keys. |
| JSON config | `config.json`, `runtime-config.json`, `firebase-config.json`, `env.json` | Fake JSON with API URL, admin URL and keys. |
| JS config | `config.js`, `runtime-config.js`, `env.js` | Fake `window.__CONFIG__` with the same trap values. |
| Admin pages | `/admin`, `/administrator`, `/phpmyadmin`, `/pma` | Fake sign-in page that never succeeds. |
| Other junk | random `*.php`, `.php.bak`, `/wp-*`, `/cgi-bin/*`, `/vendor/*`, `/actuator*`, hidden dot paths except `.well-known` | Plain 404. |
| Fake internal | `/internal/login`, `/internal/ai/v1/models`, `/internal/ai/*`, `/internal/storage*` | Fake admin login, fake AI API and S3-style errors. |
| Hidden URLs | `/internal/ai/admin/<file>/<token>` for `env`, `wp`, `sql`, `json`, `js` | Plain 404, plus a high alert naming the fake file it came from. |
| Backup lure | `/internal/backup-2024/` from the dashboard `robots.txt` | Small fake archive listing with hidden links. |
| Fake SSH | Optional `honeyports` listener | Records usernames and passwords people try; never accepts a login. |

### What the traps do

| What a bot does | What it gets |
|---|---|
| asks for a secret file | a fake one under 2 KB, the same one all day |
| tries to log in | "wrong password", and "locked" after 5 tries a day |
| uses a fake key | a refusal, and you get an alert |
| opens a hidden URL | a plain 404, and you get an alert with the source file |
| comes back more than 30 times an hour | a tiny 404 |

All traps together answer at most 10 times a second and never use more than 8 of the 40 workers. In
a test with 10,000 requests from 1,000 addresses, the dashboard still answered within 7 ms.

Fake files carry hidden per-visitor URLs, one per file. Only a bot reading a fake file should open
one, and opening it raises a high alert naming that file. No real page exists there.

For a fake AWS key that reports back from Amazon, make one at
[canarytokens.org](https://canarytokens.org) and put it in `traps.aws_id` and `traps.aws_secret`.
The fake `.env` and `config.json` also include it, so a bot that grabs only one of those still trips
the key. A free DNS token can go in `traps.dns_host` and appears as a mail server host.

To get Canarytokens alerts in Periods too, set `traps.canary_webhook` to a long random path under
the trap path, such as `/internal/ai/admin/audit-...`, and use `https://<site><path>` as the webhook
URL when creating the token. Periods keeps only the source address, token type, time and user agent
from the webhook. It never stores the management link or token secret, and it ignores the test call
sent when a webhook is saved.

[`deploy/ssh-keys-only.sh`](deploy/ssh-keys-only.sh) turns off password logins over SSH, so there is
nothing left to guess. It undoes itself after about five minutes unless you confirm that a new login
works.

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
<summary><b>Server watch</b></summary>
<br>

On by default. Once a minute Periods looks at SSH keys, accounts and sudo rights, open ports, cron
jobs, systemd services and the SSH settings. The first look only learns what is there. Your own
changes alert too, so resolve those cases. When a change appears, the alert adds the newest SSH
login from the last 15 minutes as a hint. That is context, not proof, because a local process has
no address.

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
| `periods traps` | web server block for the bot traps |
| `periods check` | checks both config files |
| `periods test-alert` | sends a test security alert |

`periods help` lists the rest.

</details>

## How light is it

Measured on a small 6 core server with 18 monitors, most checked once a minute. The fresh start
numbers are after the latest trap additions. The longer run happened earlier, before those small
handlers were added.

| | Fresh start | After about 2 hours |
| --- | --- | --- |
| Memory, dashboard and checks | 6.6 MB (peak 6.6 MB) | 14 MB (peak 14 MB) |
| Memory, security watcher | 5.3 MB (peak 5.3 MB) | 5.5 MB (peak 5.5 MB) |
| Memory, fake SSH port | not running | not running |
| CPU, all together | about 11% of one core | about 11% of one core (dashboard about 10%, watcher about 1%) |
| Data on disk | 4.0 MB | 2.3 MB, trimmed by itself |
| Anonymous huge pages | 0 | 0 |

systemd restarts the dashboard if it ever passes 400 MB. Fewer checks per minute means less CPU,
because each web check starts `curl`.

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
