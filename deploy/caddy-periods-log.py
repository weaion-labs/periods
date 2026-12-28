#!/usr/bin/env python3
"""Print a Caddyfile with Periods access logging added to every real site.

usage: caddy-periods-log.py /etc/caddy/Caddyfile [LOG_PATH] > new
Cookies and login headers are left out, and secrets in the address are blanked.
"""
import re, sys

src = open(sys.argv[1]).read()
log = sys.argv[2] if len(sys.argv) > 2 else "/var/log/caddy/periods/access.json"
if "(periods_log)" in src:
    sys.exit("already has periods_log")
secret = ["access_token", "refresh_token", "id_token", "token", "code", "state", "key", "api_key", "apikey", "password", "pass", "secret", "session", "sig", "signature", "auth", "jwt", "email", "otp"]
drop = ["request>headers>Cookie", "request>headers>Authorization", "request>headers>Referer", "request>headers>X-Api-Key", "resp_headers>Set-Cookie", "resp_headers>Location", "request>tls"]
snippet = f"""# Periods: visitor counts per site. Read by ~/periods, kept small, no cookies.
(periods_log) {{
	log {{
		output file {log} {{
			mode 0640
			roll_size 50MiB
			roll_keep 3
			roll_keep_for 2160h
		}}
		format filter {{
			wrap json
			fields {{
{chr(10).join(f"				{d} delete" for d in drop)}
				request>uri query {{
{chr(10).join(f"					replace {s} X" for s in secret)}
				}}
			}}
		}}
	}}
}}

"""
out, depth, first, sites = [], 0, True, []
for line in src.split("\n"):
    code = line.split("#")[0] if line.lstrip().startswith("#") else line
    opens = re.search(r"\{\s*$", code)
    top = depth == 0 and opens and re.match(r"^[a-z0-9]", code)
    if top and first:
        out.append(snippet.rstrip("\n") + "\n")
        first = False
    out.append(line)
    if top:
        out.append("\timport periods_log")
        sites.append(code.strip(" {"))
    if opens:
        depth += 1
    if re.match(r"^\s*\}\s*$", code):
        depth -= 1
text = "\n".join(out)
sys.stderr.write(f"{len(sites)} sites: {', '.join(sites)}\n")
sys.stdout.write(text)
