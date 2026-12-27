# Senthil

Senthil is a small, Blood-only, observe-only security sentinel for servers.

It reads local signals, scores them with explainable decision models, optionally asks an AI advisor for a second opinion, writes local case files, and sends alerts to channels you configure.

It does **not** block IPs, modify firewall rules, kill processes, rotate credentials, or change system state. It is a flight recorder + smoke detector, not an auto-remediation agent.

## Status

v1 prototype. Built for Blood `0.0.25`.

Blood is early pre-alpha. Senthil v1 keeps the risky parts out: no privileged actions, no unaudited TLS in the app, no direct provider SDKs. For external transports (Telegram/Slack/etc.) and external AI providers, use the `exec` channel/AI hook so credentials and TLS stay in tools you already trust.

## What it does

- Reads log files and command output (observe-only).
- Parses SSH/auth signals (`sshd` parser) and generic JSONL/raw lines.
- Applies deterministic rules:
  - `SSH_AUTH_FAILURE`
  - `SSH_FAIL_BURST`
  - `SSH_SUCCESS_AFTER_FAILURES`
  - `SSH_AUTH_CLOSE`
  - `PRIVILEGED_ACTIVITY`
- Tracks local state and cases in JSON files.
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
- Run loop: `run-loop --iterations N` (uses configured poll interval between ticks).
- AI advisor modes: `command` or `local_http` (localhost-only).
- Supports optional AI advisor hook (`command` mode): Senthil passes alert JSON to your command and appends its advice to the alert evidence.

## Project layout

```text
.
├── package.blood
├── main.blood          # Senthil v1 source
├── senthil.json        # example config
├── samples/auth.log    # sample log for safe simulation
└── var/                # local state/alerts (created at runtime, gitignored)
```

## Quick start

Check Blood:

```sh
blood --version
```

Validate config:

```sh
blood run -- check --config senthil.json
```

Run a safe simulation (no system changes, reads only the sample file):

```sh
blood run -- simulate --config senthil.json --input samples/auth.log --parser sshd
```

Run configured sources once (observe-only):

```sh
blood run -- run-once --config senthil.json
```

Send a test alert:

```sh
blood run -- test-alert --config senthil.json
```

List cases / stats:

```sh
blood run -- cases --config senthil.json
blood run -- stats --config senthil.json
blood run -- case-show --config senthil.json --id <case_id>
blood run -- resolve --config senthil.json --id <case_id>
blood run -- report --config senthil.json
blood run -- run-loop --config senthil.json --iterations 3
```

## Config

See `senthil.ntfy-gotify.example.json` for ntfy/gotify/webhook channel examples.



`senthil.json` is the v1 config format.

Important fields:

- `state_dir`: where Senthil stores `state.json` and alert logs.
- `sources[]`: `file` or `command` collectors.
- `alerts.channels[]`: alert destinations.
- `ai`: optional advisor hook.

Example:

```json
{
  "name": "senthil",
  "host": "my-server",
  "poll_seconds": 5,
  "state_dir": "./var",
  "sources": [
    {
      "name": "auth",
      "kind": "file",
      "path": "/var/log/auth.log",
      "parser": "sshd",
      "command": ""
    },
    {
      "name": "ssh-journal",
      "kind": "command",
      "path": "",
      "command": "journalctl -u ssh --since '5 minutes ago' --no-pager",
      "parser": "sshd"
    }
  ],
  "alerts": {
    "dedup_window_seconds": 300,
    "channels": [
      {
        "name": "console",
        "kind": "stdout",
        "min_severity": "low",
        "path": "",
        "command": "",
        "pass_payload_stdin": false,
        "rate_limit_per_hour": 0
      },
      {
        "name": "local-file",
        "kind": "file",
        "min_severity": "info",
        "path": "./var/alerts.jsonl",
        "command": "",
        "pass_payload_stdin": false,
        "rate_limit_per_hour": 0
      },
      {
        "name": "telegram",
        "kind": "exec",
        "min_severity": "high",
        "path": "",
        "command": "curl -sS -X POST https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/sendMessage --data-urlencode chat_id=$TELEGRAM_CHAT_ID --data-urlencode text=\"$SENTHIL_ALERT_TEXT\"",
        "pass_payload_stdin": false,
        "rate_limit_per_hour": 30
      }
    ]
  },
  "ai": {
    "enabled": false,
    "mode": "command",
    "command": "cat $SENTHIL_AI_PROMPT_FILE | your-ai-command",
    "prompt_file": "./var/ai-prompt.json"
  },
  "honeyports": []
}
```

## Alert payload

Senthil emits JSON alerts with stable fields:

- `id`, `case_id`, `time`, `host`
- `severity`, `verdict`, `score`
- `title`, `summary`
- `evidence[]`
- `recommended_next_steps[]`
- `source`

For `exec` channels, Senthil sets environment variables:

- `SENTHIL_ALERT_JSON`
- `SENTHIL_ALERT_TEXT`
- `SENTHIL_ALERT_TITLE`
- `SENTHIL_ALERT_SEVERITY`
- `SENTHIL_ALERT_CASE_ID`
- `SENTHIL_ALERT_VERDICT`

## AI advisor hook

The AI advisor is optional and advisory only. It cannot execute response actions.

Recommended v1 mode: `command`.

- Senthil writes alert JSON to `SENTHIL_AI_PROMPT_FILE`.
- Senthil runs your command.
- Your command can call a local model (Ollama) or any provider tool you trust.
- If stdout is JSON with `verdict`, `confidence`, `summary`, `recommended_next_step`, Senthil appends it to alert evidence.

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
- Polling/one-shot execution (`run-once`), not a long-running daemon supervisor.
- No built-in TLS transport (by design in v1).
- Blood is pre-alpha; pin toolchain and expect breaking changes.

## Next steps

- Add a real tail/follow mode with safe offsets.
- Add more parsers (nginx, sudo, nftables).
- Add honeyport collector process (high-port only, unprivileged).
- Add case listing/show commands.
- Add optional local HTTP AI mode for localhost-only model endpoints.
