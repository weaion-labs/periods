# Periods developer notes

Periods is a small observe-only trap and watch tool for one server, with uptime, traffic and security checks, written in Blood.
Read `README.md` first. Keep it light, quiet and safe for real sites.

## Safety and scope

- Periods only watches. Never add blocking, bans, firewall changes, process killing, account edits
  or hack-back.
- Traps answer from the Periods process only. No tarpits, slow pages, held connections, huge files
  or endless loops.
- Do not add a separate backend per site. One web server in front forwards only chosen trap paths.
- Never place trap routes on an app path that can exist on a real site. Prefer one trap-only or
  static site. Static sites should not pretend to run PHP or WordPress.
- Do not add LLM calls or send data to an external AI service. Canarytokens is the only optional
  outside helper, and only for fake trap values.
- Keep responses small and limits finite: trap hourly and per-second caps, worker cap, body caps,
  short logs and 90 day retention.

## Traps and honeytokens

- Fake files may include per-visitor keys and a hidden URL under `/internal/ai/admin/<file>/`.
- Hidden URL tokens are signed by `bait.secret`. Never log or commit that secret.
- Each fake file gets its own hidden URL label so alerts name the file that was read.
- Alerts from hidden URLs, fake keys and the Canarytokens webhook use normal security cases.
- The Canarytokens webhook path is configured in `traps.canary_webhook`. It must be long, random
  and must not be committed to the repository.
- Store real `traps.aws_id` and `traps.aws_secret` only in the local server config, never in git.
- `traps.dns_host` holds an optional Canarytokens DNS name used as a fake mail host.
- The Canarytokens webhook parser may keep only source IP, token type, time and user agent.
  Never store `manage_url` or the token management secret from the webhook body. Ignore the
  Canarytokens webhook verification request.
- Never store passwords typed by visitors. Keep log lines small and safe to show as text.

## Memory and tests

- Keep the idle footprint small. The dashboard should stay well under 20 MB RSS when idle.
- Do not add large allocations or block the worker pool. Run the load test after trap changes.
- `MALLOC_ARENA_MAX=2` is set in the generated units to keep thread heaps small.
- Run `blood check` and `blood test` before every commit. Do not ship when a test fails.
- For web changes run `cd web && bun run build`.
- The end-to-end check uses only a throwaway config.

## Public repo rules

- Do not commit real names, email addresses, personal domains, server names, private IPs, tokens,
  keys, webhook paths or screenshots with personal data.
- Use reserved example domains and documentation IP ranges in docs, tests and demo data.
- Write prose without em dashes or en dashes.
- Commit as the project identity, not a personal account.
